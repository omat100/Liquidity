#pragma once

#include <cstddef>
#include <memory>
#include <vector>
#include "../objects/Building.hpp"

namespace ai {
    // the shops of the world being worked on, every connection has a world of its own
    class ShopManager{
        private:
            std::vector<std::unique_ptr<object::Building>> shops;
        public:
            static ShopManager* current; // set by SimulationController before it works on its world
            ShopManager() = default;
            ShopManager(const ShopManager&) = delete;
            ShopManager& operator=(const ShopManager&) = delete;

            static ShopManager& getInstance(){
                return *current;
            }

            void addShop(std::unique_ptr<object::Building>);
            size_t getTotalShops();
            object::Building* getRandomShop();
            bool contains(const object::Building* building) const;
            bool isInsideShop(const math::Vector2& position) const;
            bool removeShop(const object::Building* building);
            void update(float dt);
            void clearPeople();
            void releaseAllPeople();
            void reset();
            // std::unique_ptr<object::Building> transferPerson(size_t index);
    };
}
