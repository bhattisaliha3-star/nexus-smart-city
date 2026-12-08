package com.citytwin.engine;

import com.citytwin.engine.enums.InfrastructureType;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

public class SimulationEngine {
    private final CityManager city;
    private final EmergencyService emergency;
    private final ScheduledExecutorService clock = Executors.newSingleThreadScheduledExecutor();
    private final AtomicInteger tickCount = new AtomicInteger();
    private final PowerHistory powerHistory = new PowerHistory();

    // Simulated clock in hours (0.0 to 24.0); starts at 20.0 (8:00 PM) and advances 15 mins per tick
    private final AtomicReference<Double> timeOfDay = new AtomicReference<>(20.0);
    private final double hoursPerTick = 0.25;

    public SimulationEngine(CityManager city, EmergencyService emergency) {
        this.city = city;
        this.emergency = emergency;
    }

    public void start() {
        clock.scheduleAtFixedRate(() -> {
            // If this task throws, the scheduler silently stops forever, so we catch everything.
            try {
                city.tickAll();
                emergency.tick();
                advanceTime();
                int tick = tickCount.incrementAndGet();
                recordPower(tick);
            } catch (Exception e) {
                System.err.println("Tick failed: " + e);
            }
        }, 1, 1, TimeUnit.SECONDS);
    }

    private void advanceTime() {
        timeOfDay.updateAndGet(prev -> (prev + hoursPerTick) % 24.0);
    }

    private void recordPower(int tick) {
        List<Map<String, Object>> power = city.describeByType(InfrastructureType.POWER_STATION);
        if (!power.isEmpty()) powerHistory.record(tick, getTimeOfDay(), getFormattedTime(), power.get(0));
    }

    public PowerHistory getPowerHistory() {
        return powerHistory;
    }

    public void stop() {
        clock.shutdownNow();
    }

    public int getTick() {
        return tickCount.get();
    }

    public double getTimeOfDay() {
        return timeOfDay.get();
    }

    public boolean isNight() {
        double h = timeOfDay.get();
        return h >= 19.0 || h < 6.0;
    }

    public String getFormattedTime() {
        double h = timeOfDay.get();
        int hour = (int) Math.floor(h) % 24;
        int minute = (int) Math.floor((h - Math.floor(h)) * 60.0);
        return String.format(Locale.US, "%02d:%02d", hour, minute);
    }
}