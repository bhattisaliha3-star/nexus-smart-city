package com.citytwin.api;

import com.citytwin.engine.CityManager;
import com.citytwin.engine.EmergencyService;
import com.citytwin.engine.PowerHistory;
import com.citytwin.engine.SimulationEngine;
import com.citytwin.engine.enums.IncidentType;
import com.citytwin.engine.enums.InfrastructureType;
import com.citytwin.engine.exception.InfrastructureNotFoundException;
import com.citytwin.engine.incident.Incident;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

public class ApiServer {
    private final CityManager city;
    private final EmergencyService emergency;
    private final SimulationEngine engine;
    private final HttpServer server;

    public ApiServer(CityManager city, EmergencyService emergency, SimulationEngine engine, int port) throws IOException {
        this.city = city;
        this.emergency = emergency;
        this.engine = engine;
        this.server = HttpServer.create(new InetSocketAddress(port), 0);
        server.createContext("/api/state", this::handleState);
        server.createContext("/api/toggle/", this::handleToggle);
        server.createContext("/api/incidents/", this::handleIncident);
        server.createContext("/api/power/history", this::handlePowerHistory);
    }

    public void start() { server.start(); }

    private void handleState(HttpExchange ex) throws IOException {
        if (handleOptions(ex)) return;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("tick", engine.getTick());
        body.put("timeOfDay", engine.getTimeOfDay());
        body.put("isNight", engine.isNight());
        body.put("formattedTime", engine.getFormattedTime());
        body.put("lights", city.describeByType(InfrastructureType.TRAFFIC_LIGHT));
        body.put("infrastructure", city.describeAll());
        body.put("emergency", emergency.describe());
        send(ex, 200, JsonWriter.toJson(body));
    }

    private void handleToggle(HttpExchange ex) throws IOException {
        if (handleOptions(ex)) return;
        String id = ex.getRequestURI().getPath().substring("/api/toggle/".length());
        try {
            city.toggleOffline(id);
            send(ex, 200, "{\"ok\":true}");
        } catch (InfrastructureNotFoundException e) {
            send(ex, 404, JsonWriter.toJson(Map.of("error", e.getMessage())));
        }
    }

    /** POST /api/incidents/ACCIDENT | FIRE | POWER_OUTAGE */
    private void handleIncident(HttpExchange ex) throws IOException {
        if (handleOptions(ex)) return;
        String name = ex.getRequestURI().getPath().substring("/api/incidents/".length());
        try {
            IncidentType type = IncidentType.valueOf(name.toUpperCase());
            Incident inc = emergency.spawn(type);
            send(ex, 200, JsonWriter.toJson(inc.describe()));
        } catch (IllegalArgumentException e) {
            send(ex, 400, JsonWriter.toJson(Map.of("error", "Unknown incident type: " + name)));
        } catch (IllegalStateException e) {
            send(ex, 409, JsonWriter.toJson(Map.of("error", e.getMessage())));
        } catch (InfrastructureNotFoundException e) {
            send(ex, 404, JsonWriter.toJson(Map.of("error", e.getMessage())));
        }
    }

    private void handlePowerHistory(HttpExchange ex) throws IOException {
        if (handleOptions(ex)) return;
        long seconds = 300;
        String q = ex.getRequestURI().getRawQuery();
        if (q != null) {
            for (String kv : q.split("&")) {
                if (kv.startsWith("seconds=")) {
                    try { seconds = Long.parseLong(kv.substring("seconds=".length())); }
                    catch (NumberFormatException ignored) { }
                }
            }
        }
        seconds = Math.max(1, Math.min(seconds, PowerHistory.CAPACITY));
        send(ex, 200, JsonWriter.toJson(engine.getPowerHistory().query(seconds, 240)));
    }

    private boolean handleOptions(HttpExchange ex) throws IOException {
        if ("OPTIONS".equals(ex.getRequestMethod())) {
            ex.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
            ex.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            ex.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type");
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return true;
        }
        return false;
    }

    private void send(HttpExchange ex, int code, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
        ex.sendResponseHeaders(code, bytes.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(bytes);
        }
    }
}