#pragma once


#include <cstddef>
#include <memory>
#include <vector>
#include "../objects/People.hpp"
#include "../navigation/Road.hpp"

namespace object { class Building; }

namespace ai {
    // the crowd of the world being worked on, every connection has a world of its own
    class CrowdManager {
        private:
            std::vector<std::unique_ptr<object::People>> people;
            const navigation::Road* staffRoad = nullptr;      // staff may also cross Staff Only zones
            std::vector<navigation::Block> visitorZones, staffZones; // ground each kind may not stand on
            const navigation::Road& roadFor(const object::People* person, const navigation::Road& road) const;
            bool isAllowed(const object::People* person, const math::Vector2& position) const;
            bool sendEmOut = false;
        public:
            static CrowdManager* current; // set by SimulationController before it works on its world
            CrowdManager() = default;
            CrowdManager(const CrowdManager&) = delete;
            CrowdManager& operator=(const CrowdManager&) = delete;

            static CrowdManager& getInstance(){
                return *current;
            }

            void setStaffRoad(const navigation::Road* road) { staffRoad = road; }
            void setZones(std::vector<navigation::Block> visitors, std::vector<navigation::Block> staff) {
                visitorZones = std::move(visitors);
                staffZones = std::move(staff);
            }
            void addPerson(std::unique_ptr<object::People>);
            size_t getTotalPeople();
            void reset();
            std::unique_ptr<object::People> transferPerson(size_t index);
            const std::vector<std::unique_ptr<object::People>>& getPeople() const { return people; }
            void assignShop(size_t index, object::Building* building, const navigation::Road& road);
            void assignRandomShop(size_t index, const navigation::Road& road);
            void sendOut(size_t index, const math::Vector2& gate, const navigation::Road& road);
            void assignRandomShops(const navigation::Road& road);
            void reroute(const navigation::Road& road);
            void update(float dt, const navigation::Road& road, const std::vector<const object::People*>& others);
            bool needEmOut() const {return sendEmOut;}
            void needEmOut(bool sendEmOut) { this->sendEmOut = sendEmOut; }
    };
}
