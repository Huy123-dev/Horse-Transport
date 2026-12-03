package com.equiflow.service;

import com.equiflow.dto.InspectionDto;
import com.equiflow.entity.Inspection;
import com.equiflow.entity.TransportRequest;
import com.equiflow.entity.User;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.HorseRepository;
import com.equiflow.repository.InspectionRepository;
import com.equiflow.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class InspectionServiceTest {

    @Mock
    private InspectionRepository inspectionRepository;
    @Mock
    private HorseRepository horseRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private RequestAccessService access;

    private InspectionService service;

    @BeforeEach
    void setUp() {
        service = new InspectionService(inspectionRepository, horseRepository, userRepository, access);
    }

    @Test
    @DisplayName("Create inspection with valid horse succeeds")
    void createInspectionSuccess() {
        UUID reqId = UUID.randomUUID();
        UUID horseId = UUID.randomUUID();
        UUID specialistId = UUID.randomUUID();

        TransportRequest tr = new TransportRequest();
        tr.setRequestId(reqId);
        tr.setHorseIds(Set.of(horseId));

        when(access.getApprovedOrThrow(reqId)).thenReturn(tr);
        when(inspectionRepository.saveAndFlush(any(Inspection.class))).thenAnswer(i -> {
            Inspection saved = i.getArgument(0);
            saved.setInspectionId(UUID.randomUUID());
            return saved;
        });

        InspectionDto.CreateRequest createReq = new InspectionDto.CreateRequest(
                reqId, horseId, "Cơ quan thú y cửa khẩu", "Ghi chú kiểm tra ban đầu", null
        );

        InspectionDto.Response res = service.create(createReq, specialistId);
        assertNotNull(res);
        assertEquals(InspectionService.PENDING, res.status());
        assertEquals("Cơ quan thú y cửa khẩu", res.agencyName());
    }

    @Test
    @DisplayName("Create inspection fails when horse not in request")
    void createInspectionFailsWhenHorseNotInRequest() {
        UUID reqId = UUID.randomUUID();
        UUID horseId = UUID.randomUUID();
        UUID otherHorseId = UUID.randomUUID();
        UUID specialistId = UUID.randomUUID();

        TransportRequest tr = new TransportRequest();
        tr.setRequestId(reqId);
        tr.setHorseIds(Set.of(otherHorseId));

        when(access.getApprovedOrThrow(reqId)).thenReturn(tr);

        InspectionDto.CreateRequest createReq = new InspectionDto.CreateRequest(
                reqId, horseId, "Cơ quan thú y", null, null
        );

        ApiException ex = assertThrows(ApiException.class, () -> service.create(createReq, specialistId));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("Ngựa không thuộc yêu cầu vận chuyển"));
    }

    @Test
    @DisplayName("Update status to PROCESSING succeeds")
    void updateStatusToProcessingSuccess() {
        UUID inspId = UUID.randomUUID();
        UUID specialistId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        Inspection insp = new Inspection();
        insp.setInspectionId(inspId);
        insp.setRequestId(reqId);
        insp.setStatus(InspectionService.PENDING);
        insp.setAgencyName("Chi cục Thú y");

        TransportRequest tr = new TransportRequest();
        tr.setRequestId(reqId);
        tr.setCustomerId(UUID.randomUUID());

        when(inspectionRepository.findById(inspId)).thenReturn(Optional.of(insp));
        when(inspectionRepository.saveAndFlush(any(Inspection.class))).thenAnswer(i -> i.getArgument(0));
        when(access.getOrThrow(reqId)).thenReturn(tr);

        InspectionDto.Response res = service.updateStatus(
                inspId,
                new InspectionDto.StatusRequest("dang xu ly", null),
                specialistId
        );

        assertNotNull(res);
        assertEquals(InspectionService.PROCESSING, res.status());
    }

    @Test
    @DisplayName("Update status to REJECTED requires remarks")
    void updateStatusToRejectedRequiresRemarks() {
        UUID inspId = UUID.randomUUID();
        UUID specialistId = UUID.randomUUID();

        Inspection insp = new Inspection();
        insp.setInspectionId(inspId);
        insp.setStatus(InspectionService.PROCESSING);

        when(inspectionRepository.findById(inspId)).thenReturn(Optional.of(insp));

        ApiException ex = assertThrows(ApiException.class, () -> service.updateStatus(
                inspId,
                new InspectionDto.StatusRequest("tu choi", "   "),
                specialistId
        ));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().contains("Vui lòng ghi rõ lý do"));
    }

    @Test
    @DisplayName("Update status to APPROVED succeeds and prevents further edits")
    void updateStatusToApprovedLocksRecord() {
        UUID inspId = UUID.randomUUID();
        UUID specialistId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        Inspection insp = new Inspection();
        insp.setInspectionId(inspId);
        insp.setRequestId(reqId);
        insp.setStatus(InspectionService.PROCESSING);
        insp.setAgencyName("Hải quan Nội Bài");

        TransportRequest tr = new TransportRequest();
        tr.setRequestId(reqId);
        tr.setCustomerId(UUID.randomUUID());

        when(inspectionRepository.findById(inspId)).thenReturn(Optional.of(insp));
        when(inspectionRepository.saveAndFlush(any(Inspection.class))).thenAnswer(i -> i.getArgument(0));
        when(access.getOrThrow(reqId)).thenReturn(tr);

        // Chuyển sang APPROVED
        InspectionDto.Response res = service.updateStatus(
                inspId,
                new InspectionDto.StatusRequest("da phe duyet", "Đạt tiêu chuẩn xuất cảnh"),
                specialistId
        );
        assertEquals(InspectionService.APPROVED, res.status());

        // Cố gắng đổi từ APPROVED sang trạng thái khác -> phải bị CONFLICT
        ApiException ex = assertThrows(ApiException.class, () -> service.updateStatus(
                inspId,
                new InspectionDto.StatusRequest("tu choi", "Lỗi phát sinh sau"),
                specialistId
        ));
        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertTrue(ex.getMessage().contains("Hồ sơ đã được phê duyệt, không thể đổi trạng thái"));
    }

    @Test
    @DisplayName("Update status with identical status is idempotent")
    void updateStatusIdempotent() {
        UUID inspId = UUID.randomUUID();
        UUID specialistId = UUID.randomUUID();

        Inspection insp = new Inspection();
        insp.setInspectionId(inspId);
        insp.setStatus(InspectionService.PROCESSING);

        when(inspectionRepository.findById(inspId)).thenReturn(Optional.of(insp));

        InspectionDto.Response res = service.updateStatus(
                inspId,
                new InspectionDto.StatusRequest("processing", null),
                specialistId
        );
        assertEquals(InspectionService.PROCESSING, res.status());
        verify(inspectionRepository, never()).saveAndFlush(any());
    }
}
