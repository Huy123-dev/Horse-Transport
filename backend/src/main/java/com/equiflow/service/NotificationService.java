package com.equiflow.service;

import com.equiflow.dto.NotificationDto;
import com.equiflow.entity.Notification;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.NotificationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final NotificationRepository repository;
    private final SimpMessagingTemplate messagingTemplate;

    @org.springframework.beans.factory.annotation.Autowired
    public NotificationService(NotificationRepository repository, @org.springframework.context.annotation.Lazy SimpMessagingTemplate messagingTemplate) {
        this.repository = repository;
        this.messagingTemplate = messagingTemplate;
    }

    public NotificationService(NotificationRepository repository) {
        this(repository, null);
    }

    @Transactional(readOnly = true)
    public List<NotificationDto.Response> findMine(UUID userId, boolean unreadOnly) {
        List<Notification> notifications = unreadOnly
                ? repository.findTop100ByRecipientUserIdAndReadFalseOrderByCreatedAtDesc(userId)
                : repository.findTop100ByRecipientUserIdOrderByCreatedAtDesc(userId);
        return notifications.stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public NotificationDto.UnreadCount unreadCount(UUID userId) {
        return new NotificationDto.UnreadCount(repository.countByRecipientUserIdAndReadFalse(userId));
    }

    @Transactional
    public NotificationDto.Response markRead(UUID notificationId, UUID userId) {
        Notification notification = repository.findByNotificationIdAndRecipientUserId(notificationId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy thông báo"));
        if (!notification.isRead()) {
            notification.setRead(true);
            notification.setReadAt(LocalDateTime.now(ZoneOffset.UTC));
            notification = repository.save(notification);
        }
        return toResponse(notification);
    }

    @Transactional
    public NotificationDto.UnreadCount markAllRead(UUID userId) {
        repository.markAllReadByRecipientUserId(userId);
        return new NotificationDto.UnreadCount(0);
    }

    @Transactional
    public Notification sendNotification(UUID recipientUserId, String type, String title, String message, String relatedEntityType, UUID relatedEntityId) {
        Notification n = new Notification();
        n.setRecipientUserId(recipientUserId);
        n.setType(type);
        n.setTitle(title);
        n.setMessage(message);
        n.setRelatedEntityType(relatedEntityType);
        n.setRelatedEntityId(relatedEntityId);
        n.setRead(false);
        n.setCreatedAt(LocalDateTime.now(ZoneOffset.UTC));
        Notification saved = repository.save(n);
        publishRealtimeNotification(saved);
        return saved;
    }

    @Transactional
    public List<Notification> sendNotifications(List<Notification> notifications) {
        if (notifications == null || notifications.isEmpty()) return List.of();
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        for (Notification n : notifications) {
            if (n.getCreatedAt() == null) {
                n.setCreatedAt(now);
            }
            n.setRead(false);
        }
        List<Notification> saved = repository.saveAll(notifications);
        for (Notification n : saved) {
            publishRealtimeNotification(n);
        }
        return saved;
    }

    private void publishRealtimeNotification(Notification notification) {
        if (messagingTemplate == null || notification == null || notification.getRecipientUserId() == null) {
            return;
        }
        NotificationDto.Response payload = toResponse(notification);
        String destination = "/topic/users/" + notification.getRecipientUserId() + "/notifications";
        runAfterCommit(() -> {
            try {
                messagingTemplate.convertAndSend(destination, payload);
                log.info("[Notification] Đã phát thông báo realtime tới {}: type={}, title={}",
                        destination, notification.getType(), notification.getTitle());
            } catch (Exception ex) {
                log.warn("[Notification] Lỗi khi phát thông báo realtime tới {}: {}", destination, ex.getMessage());
            }
        });
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    public NotificationDto.Response toResponse(Notification notification) {
        return new NotificationDto.Response(
                notification.getNotificationId(), notification.getType(), notification.getTitle(),
                notification.getMessage(), notification.getRelatedEntityType(),
                notification.getRelatedEntityId(), notification.isRead(),
                notification.getCreatedAt(), notification.getReadAt());
    }
}
