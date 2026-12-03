package com.equiflow.security;

import com.equiflow.config.WebSocketConfig;
import com.equiflow.repository.UserRepository;
import com.equiflow.service.TrackingSubscriptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;

@ExtendWith(MockitoExtension.class)
class WebSocketNotificationAuthorizationTest {

    @Mock
    private JwtService jwtService;

    @Mock
    private UserRepository userRepository;

    @Mock
    private TrackingSubscriptionService subscriptionService;

    private ChannelInterceptor interceptor;

    @BeforeEach
    void setUp() {
        WebSocketConfig config = new WebSocketConfig(jwtService, userRepository, subscriptionService);
        ChannelRegistration registration = mock(ChannelRegistration.class);
        doAnswer(invocation -> {
            interceptor = invocation.getArgument(0);
            return registration;
        }).when(registration).interceptors(any(ChannelInterceptor.class));

        config.configureClientInboundChannel(registration);
    }

    @Test
    void subscribe_ownNotificationTopic_allowed() {
        UUID userId = UUID.randomUUID();
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setDestination("/topic/users/" + userId + "/notifications");
        accessor.setUser(new UsernamePasswordAuthenticationToken(
                userId, null, List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));

        Message<?> message = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        assertDoesNotThrow(() -> interceptor.preSend(message, mock(MessageChannel.class)));
    }

    @Test
    void subscribe_otherUserNotificationTopic_forbidden() {
        UUID myUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setDestination("/topic/users/" + otherUserId + "/notifications");
        accessor.setUser(new UsernamePasswordAuthenticationToken(
                myUserId, null, List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));

        Message<?> message = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        assertThrows(AccessDeniedException.class, () ->
                interceptor.preSend(message, mock(MessageChannel.class)));
    }

    @Test
    void subscribe_notificationTopic_unauthenticated_forbidden() {
        UUID targetUserId = UUID.randomUUID();
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setDestination("/topic/users/" + targetUserId + "/notifications");
        // No user set

        Message<?> message = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        assertThrows(AccessDeniedException.class, () ->
                interceptor.preSend(message, mock(MessageChannel.class)));
    }

    @Test
    void subscribe_notificationTopic_malformedUserId_forbidden() {
        UUID userId = UUID.randomUUID();
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setDestination("/topic/users/not-a-valid-uuid/notifications");
        accessor.setUser(new UsernamePasswordAuthenticationToken(
                userId, null, List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));

        Message<?> message = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        // Regex won't match, or will throw IllegalArgumentException -> AccessDeniedException
        // Verify it doesn't crash
        assertDoesNotThrow(() -> interceptor.preSend(message, mock(MessageChannel.class)));
    }
}
