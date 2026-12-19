#include "Vehicle.hpp"

#include <cmath>

namespace object {
    Vehicle::Vehicle(std::string id, std::string model, math::Vector2 spot, math::Vector2 gate, int passengers)
    : Object(math::Transform{{gate.x, gate.y + 60.0f}, {0.0f, 0.0f}}),
      id(std::move(id)), model(std::move(model)), spot(spot), gate(gate), waiting(passengers) {
        // up the road, then sideways into the spot
        waypoints = {{gate.x, spot.y}, spot};
    }

    void Vehicle::update(float dt) {
        if (state == State::Parked || state == State::Gone || dt <= 0.0f) return;

        float remaining = speed * dt;
        while (remaining > 0.0f && waypointIndex < waypoints.size()) {
            const math::Vector2 position = getPosition();
            const math::Vector2 toWaypoint = waypoints[waypointIndex] - position;
            const float distance = math::magnitude(toWaypoint);
            if (distance > 0.01f) heading = std::atan2(toWaypoint.x, toWaypoint.y);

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
        waypoints = {{gate.x, spot.y}, roadEnd()};
        waypointIndex = 0;
    }
}
