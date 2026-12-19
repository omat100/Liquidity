#pragma once

#include "Object.hpp"
#include <string>
#include <vector>

namespace object {
    // drives up to a parking spot outside the park, lets its group out and takes them home again
    class Vehicle : public Object {
        public:
            enum class State { Arriving, Parked, Departing, Gone };

        private:
            std::string id;
            std::string model;
            math::Vector2 spot;
            math::Vector2 gate; // where its group walks into the park
            std::vector<math::Vector2> waypoints;
            size_t waypointIndex = 0;
            float speed = 6.0f;
            float heading = 3.14159265f; // driving towards the park
            float dropTimer = 0.0f;
            int waiting; // still sitting in it
            int away = 0; // out in the park
            int nextPassenger = 0;
            State state = State::Arriving;

            math::Vector2 roadEnd() const { return {gate.x, gate.y + 60.0f}; }

        public:
            Vehicle(std::string id, std::string model, math::Vector2 spot, math::Vector2 gate, int passengers);

            void update(float dt);
            bool dropOff(float dt); // true when the next passenger gets out now
            std::string nextPassengerId() { return id + "-p" + std::to_string(nextPassenger++); }
            void boarded();
            void stopDropping() { waiting = 0; if (away == 0) depart(); } // the park is closing
            void depart();

            const std::string& getId() const { return id; }
            const std::string& getModel() const { return model; }
            math::Vector2 getSpot() const { return spot; }
            math::Vector2 getGate() const { return gate; }
            float getHeading() const { return heading; }
            int getWaiting() const { return waiting; }
            State getState() const { return state; }
            const char* stateName() const {
                return state == State::Arriving ? "arriving" : state == State::Parked ? "parked"
                    : state == State::Departing ? "departing" : "gone";
            }
    };
}
