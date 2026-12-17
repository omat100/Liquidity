#pragma once


#include <cstddef>
#include <memory>
#include <vector>
#include "../objects/People.hpp"

namespace navigation { class Road; }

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
            void assignRandomShop(size_t index, const navigation::Road& road);
            void assignRandomShops(const navigation::Road& road);
            void update(float dt);
    };
}
