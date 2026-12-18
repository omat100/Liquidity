#pragma once


#include <cstddef>
#include <memory>
#include <vector>
#include "../objects/People.hpp"

namespace navigation { class Road; }
namespace object { class Building; }

namespace ai {
    // the crowd of the world being worked on, every connection has a world of its own
    class CrowdManager {
        private:
            std::vector<std::unique_ptr<object::People>> people;
        public:
            static CrowdManager* current; // set by SimulationController before it works on its world
            CrowdManager() = default;
            CrowdManager(const CrowdManager&) = delete;
            CrowdManager& operator=(const CrowdManager&) = delete;

            static CrowdManager& getInstance(){
                return *current;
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
    };
}
