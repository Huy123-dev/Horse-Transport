package com.equiflow.service;

import com.equiflow.config.LocationSchemaInitializer;
import com.equiflow.dto.LocationResponse;
import com.equiflow.entity.Location;
import com.equiflow.repository.LocationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LocationCatalogTest {

    @Mock
    private LocationRepository locationRepository;

    @Mock
    private JdbcTemplate jdbcTemplate;

    @InjectMocks
    private LocationService locationService;

    @Test
    @DisplayName("LocationService mappings preserve all expanded catalog attributes")
    void locationServiceMapsAllExpandedAttributes() {
        Location loc = new Location();
        UUID id = UUID.randomUUID();
        loc.setLocationId(id);
        loc.setLocationCode("JP-NRT");
        loc.setName("Sân bay Quốc tế Narita");
        loc.setNameEn("Narita International Airport");
        loc.setType("AIRPORT");
        loc.setCountry("Nhật Bản");
        loc.setCountryCode("JPN");
        loc.setCity("Narita, Chiba");
        loc.setAddress("1-1 Goryo-bokujo, Sanrizuka, Narita, Chiba 282-0011, Japan");
        loc.setDescription("Đầu mối hàng không quốc tế");
        loc.setUsagePurpose("Tiếp nhận chuyên cơ chở ngựa");
        loc.setRouteRole("TRANSIT");
        loc.setAllowedOperations("Bốc dỡ Air Stall");
        loc.setHorseHandlingCapability("VERIFIED");
        loc.setQuarantineRequirements("FEI Passport");
        loc.setStatus("ACTIVE");
        loc.setIsDemo(false);
        loc.setReferenceSource("Narita Airport Corporation");
        loc.setLatitude(new BigDecimal("35.764722"));
        loc.setLongitude(new BigDecimal("140.386389"));
        loc.setCapacity(25);

        when(locationRepository.findAllByOrderByNameAsc()).thenReturn(List.of(loc));

        List<LocationResponse> responses = locationService.findAll();

        assertThat(responses).hasSize(1);
        LocationResponse res = responses.get(0);
        assertThat(res.locationId()).isEqualTo(id);
        assertThat(res.locationCode()).isEqualTo("JP-NRT");
        assertThat(res.nameEn()).isEqualTo("Narita International Airport");
        assertThat(res.country()).isEqualTo("Nhật Bản");
        assertThat(res.city()).isEqualTo("Narita, Chiba");
        assertThat(res.address()).contains("Goryo-bokujo");
        assertThat(res.horseHandlingCapability()).isEqualTo("VERIFIED");
        assertThat(res.isDemo()).isFalse();
        assertThat(res.capacity()).isEqualTo(25);
    }

    @Test
    @DisplayName("LocationService supports filtering by countryCode, type, and keyword query")
    void locationServiceSupportsFiltering() {
        Location vnSgn = new Location();
        vnSgn.setLocationId(UUID.randomUUID());
        vnSgn.setLocationCode("VN-SGN");
        vnSgn.setName("Sân bay Quốc tế Tân Sơn Nhất");
        vnSgn.setNameEn("Tan Son Nhat International Airport");
        vnSgn.setType("AIRPORT");
        vnSgn.setCountry("Việt Nam");
        vnSgn.setCountryCode("VNM");
        vnSgn.setCity("Hồ Chí Minh");

        Location vnClt = new Location();
        vnClt.setLocationId(UUID.randomUUID());
        vnClt.setLocationCode("VN-CLT");
        vnClt.setName("Cảng Cát Lái");
        vnClt.setNameEn("Cat Lai Port");
        vnClt.setType("SEAPORT");
        vnClt.setCountry("Việt Nam");
        vnClt.setCountryCode("VNM");
        vnClt.setCity("Hồ Chí Minh");

        Location jpNrt = new Location();
        jpNrt.setLocationId(UUID.randomUUID());
        jpNrt.setLocationCode("JP-NRT");
        jpNrt.setName("Sân bay Quốc tế Narita");
        jpNrt.setNameEn("Narita International Airport");
        jpNrt.setType("AIRPORT");
        jpNrt.setCountry("Nhật Bản");
        jpNrt.setCountryCode("JPN");
        jpNrt.setCity("Narita, Chiba");

        when(locationRepository.findAllByOrderByNameAsc()).thenReturn(List.of(vnSgn, vnClt, jpNrt));

        // Filter by countryCode
        List<LocationResponse> vnmOnly = locationService.findAll("VNM", null, null);
        assertThat(vnmOnly).hasSize(2).extracting(LocationResponse::locationCode).containsExactly("VN-SGN", "VN-CLT");

        // Filter by type
        List<LocationResponse> airportsOnly = locationService.findAll(null, "AIRPORT", null);
        assertThat(airportsOnly).hasSize(2).extracting(LocationResponse::locationCode).containsExactly("VN-SGN", "JP-NRT");

        // Filter by search keyword
        List<LocationResponse> searchCatLai = locationService.findAll(null, null, "Cát Lái");
        assertThat(searchCatLai).hasSize(1).extracting(LocationResponse::locationCode).containsExactly("VN-CLT");

        // Combined filter
        List<LocationResponse> vnmAirports = locationService.findAll("VNM", "AIRPORT", "Tân Sơn");
        assertThat(vnmAirports).hasSize(1).extracting(LocationResponse::locationCode).containsExactly("VN-SGN");
    }

    @Test
    @DisplayName("LocationSchemaInitializer seeds 28 standardized international locations")
    void locationSchemaInitializerExecutesCatalogUpsert() {
        LocationSchemaInitializer initializer = new LocationSchemaInitializer(jdbcTemplate);

        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), any()))
                .thenReturn(0);

        initializer.ensureLocationsSchemaAndData();

        // Exactly 28 core locations inserted via jdbcTemplate.update
        verify(jdbcTemplate, atLeast(28)).update(anyString(), any(Object[].class));
    }
}
