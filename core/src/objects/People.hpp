#pragma once

#include "Object.hpp"
#include <cstddef>
#include <string>
#include <vector>

namespace object {
    class Building;

    class People : public Object{
        public:
            enum class State { Idle, Moving, Arrived };

        private:
            math::Transform transform;
            std::string id;
            std::string vehicleId; // the car or bike they came in, empty when they walked
            Building* target = nullptr;
            State state = State::Idle;
            std::vector<math::Vector2> waypoints;
            size_t waypointIndex = 0;
            float speed = 1.5f;
            float side = 1.0f;
            bool squeezing = false;
            bool staff = false;
            bool leaving = false; // on the way out through a gate
            float stuckTimer = 0.0f;
            math::Vector2 stuckPosition{0.f, 0.f};

        public:
            People(math::Transform transform)
            : transform(transform), Object(transform) {}

            void assignBuilding(Building* building, std::vector<math::Vector2> route);
            void clearTarget();
            void leaveBy(std::vector<math::Vector2> route);
            bool isLeaving() const { return leaving; }
            void update(float dt);
            void walkTo(const math::Vector2& spot, float dt);
            bool isStuck(float dt);
            float getSide() const { return side; }
            bool isSqueezing() const { return squeezing; }
            std::vector<math::Vector2> getRoute() const { return {waypoints.begin() + waypointIndex, waypoints.end()}; }
            math::Vector2 getGoal() const { return waypoints.empty() ? getPosition() : waypoints.back(); }
            bool isNearGoal() const { return state == State::Moving && math::distance(getPosition(), getGoal()) < 1.0f; }
            bool hasArrived() const { return state == State::Arrived; }
            Building* getTarget() const { return target; }
            bool isStaff() const { return staff; }
            void setStaff(bool newStaff) { staff = newStaff; }
            void setSpeed(float newSpeed) { speed = newSpeed; }
            void setId(const std::string& newId) { id = newId; }
            const std::string& getId() const { return id; }
            void setVehicleId(const std::string& newId) { vehicleId = newId; }
            const std::string& getVehicleId() const { return vehicleId; }
            // straight along the route, used outside the park where nothing is in the way
            void followRoute(std::vector<math::Vector2> route) {
                target = nullptr;
                waypoints = std::move(route);
                waypointIndex = 0;
                state = waypoints.empty() ? State::Arrived : State::Moving;
            }
    };
}
