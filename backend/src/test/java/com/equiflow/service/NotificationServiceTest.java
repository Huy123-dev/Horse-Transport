package com.equiflow.service;

import com.equiflow.dto.NotificationDto;
import com.equiflow.entity.Notification;
import com.equiflow.repository.NotificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationRepository repository;

    @Mock
    private SimpMessagingTemplate messagingTemplate;

    private NotificationService service;

    @BeforeEach
    void setUp() {
        service = new NotificationService(repository, messagingTemplate);
    }

    @Test
    void sendNotification_savesToDbAndPushesToUserTopic() {
        UUID userId = UUID.randomUUID();
        UUID entityId = UUID.randomUUID();
        UUID notifId = UUID.randomUUID();

        when(repository.save(any(Notification.class))).thenAnswer(inv -> {
            Notification n = inv.getArgument(0);
            n.setNotificationId(notifId);
            return n;
        });

        Notification result = service.sendNotification(
                userId, "REQUEST_STATUS", "Yêu cầu mới", "Bạn có một yêu cầu mới",
                "transport_requests", entityId);

        assertNotNull(result);
        assertEquals(notifId, result.getNotificationId());
        assertEquals(userId, result.getRecipientUserId());
        assertEquals("REQUEST_STATUS", result.getType());
        assertEquals("Yêu cầu mới", result.getTitle());
        assertFalse(result.isRead());

        verify(repository).save(any(Notification.class));
        verify(messagingTemplate).convertAndSend(
                eq("/topic/users/" + userId + "/notifications"),
                any(NotificationDto.Response.class)
        );
    }

    @Test
    void findMine_returnsNotifications() {
        UUID userId = UUID.randomUUID();
        Notification n = new Notification();
        n.setNotificationId(UUID.randomUUID());
        n.setRecipientUserId(userId);
        n.setType("PLAN_UPDATE");
        n.setTitle("Cập nhật kế hoạch");
        n.setCreatedAt(LocalDateTime.now(ZoneOffset.UTC));

        when(repository.findTop100ByRecipientUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of(n));

        List<NotificationDto.Response> responses = service.findMine(userId, false);
        assertEquals(1, responses.size());
        assertEquals(n.getNotificationId(), responses.get(0).notificationId());
        assertEquals("PLAN_UPDATE", responses.get(0).type());
    }

    @Test
    void unreadCount_returnsCount() {
        UUID userId = UUID.randomUUID();
        when(repository.countByRecipientUserIdAndReadFalse(userId)).thenReturn(5L);

        NotificationDto.UnreadCount unread = service.unreadCount(userId);
        assertEquals(5L, unread.count());
    }

    @Test
    void markRead_updatesReadStatus() {
        UUID userId = UUID.randomUUID();
        UUID notifId = UUID.randomUUID();
        Notification n = new Notification();
        n.setNotificationId(notifId);
        n.setRecipientUserId(userId);
        n.setRead(false);

        when(repository.findByNotificationIdAndRecipientUserId(notifId, userId)).thenReturn(Optional.of(n));
        when(repository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));

        NotificationDto.Response res = service.markRead(notifId, userId);
        assertTrue(res.read());
        assertNotNull(res.readAt());
    }

    @Test
    void markAllRead_callsRepository() {
        UUID userId = UUID.randomUUID();

        NotificationDto.UnreadCount res = service.markAllRead(userId);
        assertEquals(0L, res.count());
        verify(repository).markAllReadByRecipientUserId(userId);
    }
}
