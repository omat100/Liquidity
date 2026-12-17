#pragma once


#include <cstddef>
#include <memory>
#include <vector>
#include "../objects/People.hpp"

namespace navigation { class Road; }
namespace object { class Building; }

namespace ai {
    // this is a singleton class
    class CrowdManager {
        private:
            std::vector<std::unique_ptr<object::People>> people;
            CrowdManager() = default;
        public:
            CrowdManager(const CrowdManager&) = delete;
            CrowdManager& operator=(const CrowdManager&) = delete;

            static CrowdManager& getInstance(){
                static CrowdManager crowdManager;
                return crowdManager;
            }

            void addPerson(std::unique_ptr<object::People>);
            size_t getTotalPeople();
            void reset();
            std::unique_ptr<object::People> transferPerson(size_t index);
            const std::vector<std::unique_ptr<object::People>>& getPeople() const { return people; }
            void assignShop(size_t index, object::Building* building, const navigation::Road& road);
            void assignRandomShop(size_t index, const navigation::Road& road);
            void assignRandomShops(const navigation::Road& road);
            void reroute(const navigation::Road& road);
            void update(float dt, const navigation::Road& road, const std::vector<const object::People*>& others);
    };
}
