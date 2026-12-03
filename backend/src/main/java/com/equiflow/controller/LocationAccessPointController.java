package com.equiflow.controller;

import com.equiflow.dto.LocationAccessPointDto;
import com.equiflow.dto.MessageResponse;
import com.equiflow.entity.User;
import com.equiflow.repository.UserRepository;
import com.equiflow.service.LocationAccessPointService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/locations/{locationId}/access-points")
public class LocationAccessPointController {

    private final LocationAccessPointService service;
    private final UserRepository userRepository;

    public LocationAccessPointController(LocationAccessPointService service, UserRepository userRepository) {
        this.service = service;
        this.userRepository = userRepository;
    }

    @GetMapping
    public List<LocationAccessPointDto.Response> getByLocation(@PathVariable UUID locationId) {
        return service.findByLocationId(locationId);
    }

    @GetMapping("/{accessPointId}")
    public LocationAccessPointDto.Response getById(@PathVariable UUID locationId, @PathVariable UUID accessPointId) {
        return service.findById(locationId, accessPointId);
    }

    @PostMapping
    public ResponseEntity<LocationAccessPointDto.Response> create(
            @PathVariable UUID locationId,
            @Valid @RequestBody LocationAccessPointDto.Request req,
            Authentication auth,
            HttpServletRequest request
    ) {
        UUID userId = extractUserId(auth);
        String userName = extractUserName(userId);
        String ip = request != null ? request.getRemoteAddr() : null;
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(locationId, req, userId, userName, ip));
    }

    @PutMapping("/{accessPointId}")
    public LocationAccessPointDto.Response update(
            @PathVariable UUID locationId,
            @PathVariable UUID accessPointId,
            @Valid @RequestBody LocationAccessPointDto.Request req,
            Authentication auth,
            HttpServletRequest request
    ) {
        UUID userId = extractUserId(auth);
        String userName = extractUserName(userId);
        String ip = request != null ? request.getRemoteAddr() : null;
        return service.update(locationId, accessPointId, req, userId, userName, ip);
    }

    @PatchMapping("/{accessPointId}/verify")
    public LocationAccessPointDto.Response verify(
            @PathVariable UUID locationId,
            @PathVariable UUID accessPointId,
            @Valid @RequestBody LocationAccessPointDto.VerifyRequest req,
            Authentication auth,
            HttpServletRequest request
    ) {
        UUID userId = extractUserId(auth);
        String userName = extractUserName(userId);
        String ip = request != null ? request.getRemoteAddr() : null;
        return service.verify(locationId, accessPointId, req, userId, userName, ip);
    }

    @DeleteMapping("/{accessPointId}")
    public MessageResponse delete(
            @PathVariable UUID locationId,
            @PathVariable UUID accessPointId,
            Authentication auth,
            HttpServletRequest request
    ) {
        UUID userId = extractUserId(auth);
        String ip = request != null ? request.getRemoteAddr() : null;
        return service.delete(locationId, accessPointId, userId, ip);
    }

    private UUID extractUserId(Authentication auth) {
        return auth != null && auth.getPrincipal() instanceof UUID u ? u : null;
    }

    private String extractUserName(UUID userId) {
        if (userId == null) return "Authorized Staff";
        return userRepository.findById(userId).map(User::getName).orElse("Authorized Staff");
    }
}
