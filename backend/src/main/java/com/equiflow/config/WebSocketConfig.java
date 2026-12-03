package com.equiflow.config;

import com.equiflow.entity.User;
import com.equiflow.repository.UserRepository;
import com.equiflow.security.AuthUtil;
import com.equiflow.security.JwtService;
import com.equiflow.service.TrackingSubscriptionService;
import io.jsonwebtoken.Claims;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cấu hình Spring WebSocket STOMP Message Broker cho hệ thống Real-time Tracking.
 * Tích hợp ChannelInterceptor kiểm soát bảo mật:
 * 1. Xác thực JWT Token ở khung STOMP CONNECT (tránh truyền token qua URL/query parameter).
 * 2. Phân quyền chặt chẽ ở khung STOMP SUBSCRIBE: chặn đứng mọi nỗ lực theo dõi trái phép.
 */
@Configuration
@EnableWebSocketMessageBroker
@Order(Ordered.HIGHEST_PRECEDENCE + 99)
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final Logger log = LoggerFactory.getLogger(WebSocketConfig.class);
    private static final Pattern PLAN_TOPIC_PATTERN = Pattern.compile("^/topic/transport-plans/([0-9a-fA-F-]+)(/.*)?$");
    private static final Pattern USER_NOTIF_PATTERN = Pattern.compile("^/topic/users/([0-9a-fA-F-]+)/notifications$");

    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final TrackingSubscriptionService subscriptionService;
    private final List<String> allowedOrigins;

    @org.springframework.beans.factory.annotation.Autowired
    public WebSocketConfig(JwtService jwtService,
                           UserRepository userRepository,
                           @org.springframework.context.annotation.Lazy TrackingSubscriptionService subscriptionService,
                           @org.springframework.beans.factory.annotation.Value("${app.cors.allowed-origins:http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173}") List<String> allowedOrigins) {
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.subscriptionService = subscriptionService;
        this.allowedOrigins = allowedOrigins;
    }

    public WebSocketConfig(JwtService jwtService,
                           UserRepository userRepository,
                           TrackingSubscriptionService subscriptionService) {
        this(jwtService, userRepository, subscriptionService, List.of("http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5173"));
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        // Kích hoạt Simple in-memory message broker cho các topic
        config.enableSimpleBroker("/topic");
        config.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        String[] origins = (allowedOrigins != null && !allowedOrigins.isEmpty())
                ? allowedOrigins.toArray(new String[0])
                : new String[]{"http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5173"};

        // Điểm kết nối WebSocket STOMP
        registry.addEndpoint("/ws/tracking")
                .setAllowedOrigins(origins);

        // Điểm kết nối hỗ trợ SockJS fallback
        registry.addEndpoint("/ws/tracking")
                .setAllowedOrigins(origins)
                .withSockJS();
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor == null) return message;

                StompCommand command = accessor.getCommand();

                // 1. Xác thực JWT khi kết nối STOMP CONNECT
                if (StompCommand.CONNECT.equals(command)) {
                    String authHeader = accessor.getFirstNativeHeader("Authorization");
                    if (authHeader == null || authHeader.isBlank()) {
                        authHeader = accessor.getFirstNativeHeader("token");
                    }

                    if (authHeader == null || authHeader.isBlank()) {
                        log.warn("[WebSocket] Kết nối bị từ chối: Thiếu tiêu đề Authorization trong STOMP CONNECT");
                        throw new AuthenticationCredentialsNotFoundException("Thiếu token xác thực để kết nối WebSocket.");
                    }

                    String token = authHeader.startsWith("Bearer ") ? authHeader.substring(7).trim() : authHeader.trim();
                    try {
                        Claims claims = jwtService.parse(token);
                        UUID userId = UUID.fromString(claims.getSubject());
                        User user = userRepository.findById(userId).orElse(null);

                        if (user == null || !user.isActive()) {
                            log.warn("[WebSocket] Người dùng {} không tồn tại hoặc đã bị vô hiệu hóa", userId);
                            throw new AuthenticationCredentialsNotFoundException("Tài khoản không hợp lệ hoặc đã bị vô hiệu hóa.");
                        }

                        Authentication auth = new UsernamePasswordAuthenticationToken(
                                userId,
                                null,
                                List.of(new SimpleGrantedAuthority("ROLE_" + user.getRoleId()))
                        );
                        accessor.setUser(auth);
                        log.debug("[WebSocket] Xác thực thành công người dùng {} (Role: {})", userId, user.getRoleId());
                    } catch (Exception ex) {
                        log.warn("[WebSocket] Xác thực thất bại: {}", ex.getMessage());
                        throw new AuthenticationCredentialsNotFoundException("Token xác thực không hợp lệ: " + ex.getMessage(), ex);
                    }
                }

                // 2. Kiểm soát phân quyền khi đăng ký lắng nghe topic (STOMP SUBSCRIBE)
                if (StompCommand.SUBSCRIBE.equals(command)) {
                    String destination = accessor.getDestination();
                    if (destination != null) {
                        Matcher matcher = PLAN_TOPIC_PATTERN.matcher(destination);
                        if (matcher.matches()) {
                            String planIdStr = matcher.group(1);
                            try {
                                UUID planId = UUID.fromString(planIdStr);
                                Authentication auth = (Authentication) accessor.getUser();
                                if (auth == null) {
                                    throw new AccessDeniedException("Người dùng chưa được xác thực.");
                                }

                                UUID userId = AuthUtil.userId(auth);
                                subscriptionService.assertCanSubscribe(planId, userId, auth.getAuthorities());
                                log.debug("[WebSocket] Cho phép user {} subscribe topic {}", userId, destination);
                            } catch (AccessDeniedException ade) {
                                log.warn("[WebSocket] Từ chối đăng ký topic {}: {}", destination, ade.getMessage());
                                throw ade;
                            } catch (IllegalArgumentException iae) {
                                log.warn("[WebSocket] Định dạng planId không hợp lệ trong destination: {}", destination);
                                throw new AccessDeniedException("Định dạng planId không hợp lệ.", iae);
                            }
                        }

                        Matcher notifMatcher = USER_NOTIF_PATTERN.matcher(destination);
                        if (notifMatcher.matches()) {
                            String targetUserIdStr = notifMatcher.group(1);
                            try {
                                UUID targetUserId = UUID.fromString(targetUserIdStr);
                                Authentication auth = (Authentication) accessor.getUser();
                                if (auth == null) {
                                    throw new AccessDeniedException("Người dùng chưa được xác thực.");
                                }

                                UUID userId = AuthUtil.userId(auth);
                                if (!userId.equals(targetUserId)) {
                                    log.warn("[WebSocket] Từ chối user {} subscribe kênh thông báo của user {}", userId, targetUserId);
                                    throw new AccessDeniedException("Không có quyền theo dõi thông báo của người dùng khác.");
                                }
                                log.debug("[WebSocket] Cho phép user {} subscribe kênh thông báo {}", userId, destination);
                            } catch (AccessDeniedException ade) {
                                log.warn("[WebSocket] Từ chối đăng ký topic {}: {}", destination, ade.getMessage());
                                throw ade;
                            } catch (IllegalArgumentException iae) {
                                log.warn("[WebSocket] Định dạng userId không hợp lệ trong destination: {}", destination);
                                throw new AccessDeniedException("Định dạng userId không hợp lệ.", iae);
                            }
                        }
                    }
                }

                return message;
            }
        });
    }
}
