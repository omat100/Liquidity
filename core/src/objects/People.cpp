#include "People.hpp"

namespace object {
    void People::assignBuilding(Building* building, std::vector<math::Vector2> route) {
        target = building;
        waypoints = std::move(route);
        waypointIndex = 0;

        if (!target) {
            state = State::Idle;
            return;
        }

        state = waypoints.empty() ? State::Arrived : State::Moving;
    }

    void People::clearTarget() {
        target = nullptr;
        state = State::Idle;
        waypoints.clear();
        waypointIndex = 0;
    }

    void People::update(float dt) {
        if (state != State::Moving || dt <= 0.0f) return;

        float remaining = speed * dt;

        while (remaining > 0.0f && waypointIndex < waypoints.size()) {
            const math::Vector2 position = getPosition();
            const math::Vector2 toWaypoint = waypoints[waypointIndex] - position;
            const float distance = math::magnitude(toWaypoint);

            if (distance <= remaining || distance < 1e-5f) {
                setPosition(waypoints[waypointIndex]);
                remaining -= distance;
                waypointIndex++;
            } else {
                setPosition(position + math::scalar(math::unitVector(toWaypoint), remaining));
                remaining = 0.0f;
            }
        }

        if (waypointIndex >= waypoints.size()) {
            state = State::Arrived;
        }
    }
}
