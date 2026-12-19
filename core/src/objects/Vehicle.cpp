#include "Vehicle.hpp"

#include <cmath>

namespace object {
    Vehicle::Vehicle(std::string id, std::string model, math::Vector2 spot, math::Vector2 gate, int passengers)
    : Object(math::Transform{{gate.x - 1.0f, gate.y + 60.0f}, {0.0f, 0.0f}}),
      id(std::move(id)), model(std::move(model)), spot(spot), gate(gate), waiting(passengers) {
        // up the inbound lane, then turn straight into the spot beside the road
        waypoints = {{lane(true), spot.y}, spot};
    }

    void Vehicle::update(float dt, bool blocked) {
        if (state == State::Parked || state == State::Gone || dt <= 0.0f) return;
        // wait for the car ahead, but not forever so two cars never wait for each other
        if (blocked && blockedTimer < 3.0f) {
            blockedTimer += dt;
            return;
        }
        blockedTimer = 0.0f;

        float remaining = speed * dt;
        while (remaining > 0.0f && waypointIndex < waypoints.size()) {
            const math::Vector2 position = getPosition();
            const math::Vector2 toWaypoint = waypoints[waypointIndex] - position;
            const float distance = math::magnitude(toWaypoint);
            // backing out of the spot it keeps facing the same way
            const bool reversing = state == State::Departing && waypointIndex == 0;
            if (distance > 0.01f && !reversing) heading = std::atan2(toWaypoint.x, toWaypoint.y);

            if (distance <= remaining) {
                setPosition(waypoints[waypointIndex]);
                remaining -= distance;
                waypointIndex++;
            } else {
                setPosition(position + math::scalar(math::unitVector(toWaypoint), remaining));
                remaining = 0.0f;
            }
        }

        if (waypointIndex >= waypoints.size()) {
            state = state == State::Arriving ? State::Parked : State::Gone;
        }
    }

    bool Vehicle::dropOff(float dt) {
        if (state != State::Parked || waiting <= 0) return false;
        dropTimer += dt;
        if (dropTimer < 0.6f) return false;
        dropTimer = 0.0f;
        waiting--;
        away++;
        return true;
    }

    void Vehicle::boarded() {
        if (away > 0) away--;
        if (away == 0 && waiting == 0) depart();
    }

    void Vehicle::depart() {
        if (state == State::Departing || state == State::Gone) return;
        state = State::Departing;
        waiting = 0;
        waypoints = {{lane(false), spot.y}, {lane(false), gate.y + 60.0f}};
        waypointIndex = 0;
    }
}
