package com.citytwin.engine;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Bounded history of power station readings, one per simulation tick (about 1 per second). */
public class PowerHistory {
    public static final int CAPACITY = 3600;

    private static final class Reading {
        final long epochMs;
        final int tick;
        final double timeOfDay;
        final String simTime;
        final Map<String, Object> data;

        Reading(long epochMs, int tick, double timeOfDay, String simTime, Map<String, Object> data) {
            this.epochMs = epochMs;
            this.tick = tick;
            this.timeOfDay = timeOfDay;
            this.simTime = simTime;
            this.data = data;
        }

        Double percent() {
            Object v = data.get("loadPercent");
            return v instanceof Number ? ((Number) v).doubleValue() : null;
        }

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("t", epochMs);
            m.put("tick", tick);
            m.put("simTime", simTime);
            m.put("timeOfDay", timeOfDay);
            for (Map.Entry<String, Object> e : data.entrySet()) {
                String k = e.getKey();
                if (k.equals("id") || k.equals("type") || k.equals("name")) continue;
                m.put(k, e.getValue());
            }
            return m;
        }
    }

    private final Deque<Reading> buffer = new ArrayDeque<>();

    public synchronized void record(int tick, double timeOfDay, String simTime, Map<String, Object> described) {
        buffer.addLast(new Reading(System.currentTimeMillis(), tick, timeOfDay, simTime, new LinkedHashMap<>(described)));
        while (buffer.size() > CAPACITY) buffer.removeFirst();
    }

    public synchronized Map<String, Object> query(long windowSeconds, int maxPoints) {
        long cutoff = System.currentTimeMillis() - windowSeconds * 1000;
        List<Reading> win = new ArrayList<>();
        for (Reading r : buffer) if (r.epochMs >= cutoff) win.add(r);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("windowSeconds", windowSeconds);
        out.put("capacity", CAPACITY);
        out.put("count", win.size());

        Double peak = null;
        Double min = null;
        for (Reading r : win) {
            Double p = r.percent();
            if (p == null) continue;
            if (peak == null || p > peak) peak = p;
            if (min == null || p < min) min = p;
        }
        if (peak != null) out.put("peak", peak);
        if (min != null) out.put("min", min);

        if (!win.isEmpty()) {
            out.put("latest", win.get(win.size() - 1).toMap());
            if (win.size() > 1) {
                Double prev = win.get(win.size() - 2).percent();
                if (prev != null) out.put("previous", prev);
            }
        }

        int n = win.size();
        int stride = Math.max(1, (int) Math.ceil(n / (double) Math.max(1, maxPoints)));
        List<Map<String, Object>> points = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            if ((n - 1 - i) % stride == 0) points.add(win.get(i).toMap());
        }
        out.put("points", points);
        return out;
    }
}
