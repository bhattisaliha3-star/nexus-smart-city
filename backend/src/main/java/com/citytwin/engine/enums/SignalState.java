package com.citytwin.engine.enums;

public enum SignalState {
    RED, GREEN, YELLOW;

    public SignalState next() {
        return switch (this) {
            case RED -> GREEN;
            case GREEN -> YELLOW;
            case YELLOW -> RED;
        };
    }
}