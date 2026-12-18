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

    // walks to a gate, no building at the end
    void People::leaveBy(std::vector<math::Vector2> route) {
        target = nullptr;
        leaving = true;
        waypoints = std::move(route);
        waypointIndex = 0;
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

            if (distance <= 0.1f) {
                waypointIndex++;
            } else if (distance <= remaining) {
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

    void People::walkTo(const math::Vector2& spot, float dt) {
        state = State::Arrived;
        const math::Vector2 toSpot = spot - getPosition();
        const float distance = math::magnitude(toSpot);
        if (distance <= speed * dt) setPosition(spot);
        else setPosition(getPosition() + math::scalar(math::unitVector(toSpot), speed * dt));
    }

    // true when the person barely moved in the last 2 seconds, then they squeeze past on the other side
    bool People::isStuck(float dt) {
        stuckTimer += dt;
        if (state == State::Moving && stuckTimer < 2.0f) return false;

        const bool stuck = state == State::Moving && math::distance(getPosition(), stuckPosition) < 0.3f;
        stuckTimer = 0.0f;
        stuckPosition = getPosition();
        squeezing = stuck;
        if (stuck) side = -side;
        return stuck;
    }
}
