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
            Building* target = nullptr;
            State state = State::Idle;
            std::vector<math::Vector2> waypoints;
            size_t waypointIndex = 0;
            float speed = 1.5f;

        public:
            People(math::Transform transform)
            : transform(transform), Object(transform) {}

            void assignBuilding(Building* building, std::vector<math::Vector2> route);
            void clearTarget();
            void update(float dt);
            bool hasArrived() const { return state == State::Arrived; }
            Building* getTarget() const { return target; }
            void setSpeed(float newSpeed) { speed = newSpeed; }
            void setId(const std::string& newId) { id = newId; }
            const std::string& getId() const { return id; }
    };
}
