package com.equiflow.service;

import com.equiflow.dto.LocationRequest;
import com.equiflow.dto.LocationResponse;
import com.equiflow.entity.Location;
import com.equiflow.exception.ApiException;
import com.equiflow.repository.LocationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class LocationService {

    private final LocationRepository locationRepository;

    public LocationService(LocationRepository locationRepository) {
        this.locationRepository = locationRepository;
    }

    public List<LocationResponse> findAll() {
        return findAll(null, null, null);
    }

    public List<LocationResponse> findAll(String countryCode, String type, String q) {
        return locationRepository.findAllByOrderByNameAsc().stream()
                .filter(l -> l.getIsCoreCatalog() == null || Boolean.TRUE.equals(l.getIsCoreCatalog()))
                .filter(l -> !"SEAPORT".equalsIgnoreCase(l.getType()))
                .filter(l -> l.getStatus() == null || "ACTIVE".equalsIgnoreCase(l.getStatus()))
                .filter(l -> matchesCountry(l, countryCode))
                .filter(l -> matchesType(l, type))
                .filter(l -> matchesQuery(l, q))
                .map(LocationService::toResponse)
                .toList();
    }

    private static boolean matchesCountry(Location l, String countryCode) {
        if (countryCode == null || countryCode.isBlank()) return true;
        return countryCode.trim().equalsIgnoreCase(l.getCountryCode());
    }

    private static boolean matchesType(Location l, String type) {
        if (type == null || type.isBlank()) return true;
        return type.trim().equalsIgnoreCase(l.getType());
    }

    private static boolean matchesQuery(Location l, String q) {
        if (q == null || q.isBlank()) return true;
        String term = q.trim().toLowerCase(Locale.ROOT);
        return (l.getName() != null && l.getName().toLowerCase(Locale.ROOT).contains(term))
                || (l.getNameEn() != null && l.getNameEn().toLowerCase(Locale.ROOT).contains(term))
                || (l.getLocationCode() != null && l.getLocationCode().toLowerCase(Locale.ROOT).contains(term))
                || (l.getCity() != null && l.getCity().toLowerCase(Locale.ROOT).contains(term))
                || (l.getCountry() != null && l.getCountry().toLowerCase(Locale.ROOT).contains(term))
                || (l.getAddress() != null && l.getAddress().toLowerCase(Locale.ROOT).contains(term));
    }

    public LocationResponse findById(UUID id) {
        return toResponse(getOrThrow(id));
    }

    public LocationResponse create(LocationRequest req) {
        Location location = new Location();
        apply(location, req);
        return toResponse(locationRepository.save(location));
    }

    public LocationResponse update(UUID id, LocationRequest req) {
        Location location = getOrThrow(id);
        apply(location, req);
        return toResponse(locationRepository.save(location));
    }

    private Location getOrThrow(UUID id) {
        return locationRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy địa điểm"));
    }

    private static void apply(Location l, LocationRequest req) {
        l.setName(req.name().trim());
        l.setType(req.type().trim());
        l.setLatitude(req.latitude());
        l.setLongitude(req.longitude());
        l.setCapacity(req.capacity());
        l.setContactInfo(blankToNull(req.contactInfo()));
        l.setCountryCode(req.countryCode().trim().toUpperCase(Locale.ROOT));

        if (req.locationCode() != null) l.setLocationCode(blankToNull(req.locationCode()));
        if (req.nameEn() != null) l.setNameEn(blankToNull(req.nameEn()));
        if (req.country() != null) l.setCountry(blankToNull(req.country()));
        if (req.city() != null) l.setCity(blankToNull(req.city()));
        if (req.address() != null) l.setAddress(blankToNull(req.address()));
        if (req.description() != null) l.setDescription(blankToNull(req.description()));
        if (req.usagePurpose() != null) l.setUsagePurpose(blankToNull(req.usagePurpose()));
        if (req.routeRole() != null) l.setRouteRole(blankToNull(req.routeRole()));
        if (req.allowedOperations() != null) l.setAllowedOperations(blankToNull(req.allowedOperations()));
        if (req.horseHandlingCapability() != null) l.setHorseHandlingCapability(blankToNull(req.horseHandlingCapability()));
        if (req.quarantineRequirements() != null) l.setQuarantineRequirements(blankToNull(req.quarantineRequirements()));
        if (req.status() != null) l.setStatus(blankToNull(req.status()));
        if (req.isDemo() != null) l.setIsDemo(req.isDemo());
        if (req.referenceSource() != null) l.setReferenceSource(blankToNull(req.referenceSource()));
    }

    private static String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private static LocationResponse toResponse(Location l) {
        return new LocationResponse(
                l.getLocationId(),
                l.getName(),
                l.getType(),
                l.getLatitude(),
                l.getLongitude(),
                l.getCapacity(),
                l.getContactInfo(),
                l.getCountryCode(),
                l.getLocationCode(),
                l.getNameEn(),
                l.getCountry(),
                l.getCity(),
                l.getAddress(),
                l.getDescription(),
                l.getUsagePurpose(),
                l.getRouteRole(),
                l.getAllowedOperations(),
                l.getHorseHandlingCapability(),
                l.getQuarantineRequirements(),
                l.getStatus() != null ? l.getStatus() : "ACTIVE",
                l.getIsDemo() != null ? l.getIsDemo() : false,
                l.getReferenceSource(),
                l.getIsCoreCatalog() != null ? l.getIsCoreCatalog() : true,
                l.getParentLocationId()
        );
    }

    public static boolean canBeStart(Location l) {
        if (l == null) return false;
        String type = l.getType();
        if ("QUARANTINE_CHECKPOINT".equalsIgnoreCase(type)) return false;
        String cap = l.getHorseHandlingCapability();
        if ("NOT_ALLOWED".equalsIgnoreCase(cap)) return false;
        if ("SUSPENDED_TEMPORARILY".equalsIgnoreCase(cap) || "SUSPENDED_TEMPORARILY".equalsIgnoreCase(l.getStatus())) return false;
        if ("PENDING_LOCATION_VERIFICATION".equalsIgnoreCase(cap) || "PENDING_LOCATION_VERIFICATION".equalsIgnoreCase(l.getStatus())) return false;
        return l.getLatitude() != null && l.getLongitude() != null;
    }
}
