package com.citytwin.engine;

import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.enums.OperationalStatus;
import com.citytwin.engine.exception.InfrastructureNotFoundException;
import com.citytwin.engine.model.Infrastructure;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Owns every city object. All methods are synchronized because the clock thread and HTTP threads both use it. */
public class CityManager {
    private final Map<String, Infrastructure> objects = new LinkedHashMap<>();

    public synchronized void register(Infrastructure item) {
        if (objects.containsKey(item.getId())) {
            throw new IllegalArgumentException("Duplicate id: " + item.getId());
        }
        objects.put(item.getId(), item);
    }

    public synchronized Infrastructure get(String id) throws InfrastructureNotFoundException {
        Infrastructure item = objects.get(id);
        if (item == null) throw new InfrastructureNotFoundException(id);
        return item;
    }

    /** Generic method: getAll(Hospital.class) returns List<Hospital>. */
    public synchronized <T extends Infrastructure> List<T> getAll(Class<T> type) {
        List<T> result = new ArrayList<>();
        for (Infrastructure item : objects.values()) {
            if (type.isInstance(item)) result.add(type.cast(item));
        }
        return result;
    }

    /** Polymorphism: each object's own tick() runs. */
    public synchronized void tickAll() {
        for (Infrastructure item : objects.values()) item.tick();
    }

    public synchronized List<Map<String, Object>> describeAll() {
        List<Map<String, Object>> list = new ArrayList<>();
        for (Infrastructure item : objects.values()) list.add(item.describe());
        return list;
    }

    public synchronized List<Map<String, Object>> describeByType(InfrastructureType type) {
        List<Map<String, Object>> list = new ArrayList<>();
        for (Infrastructure item : objects.values()) {
            if (item.getType() == type) list.add(item.describe());
        }
        return list;
    }

    public synchronized OperationalStatus toggleOffline(String id) throws InfrastructureNotFoundException {
        Infrastructure item = get(id);
        item.setStatus(item.getStatus() == OperationalStatus.OFFLINE
                ? OperationalStatus.OPERATIONAL
                : OperationalStatus.OFFLINE);
        return item.getStatus();
    }
}