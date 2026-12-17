#pragma once

#include <cstddef>
#include <memory>
#include <vector>
#include "../objects/Building.hpp"

namespace ai {
    // this is a singleton
    class ShopManager{
        private:
            std::vector<std::unique_ptr<object::Building>> shops;
            ShopManager() = default;
        public:
            ShopManager(const ShopManager&) = delete;
            ShopManager& operator=(const ShopManager&) = delete;

            static ShopManager& getInstance(){
                static ShopManager crowdManager;
                return crowdManager;
            }

            void addShop(std::unique_ptr<object::Building>);
            size_t getTotalShops();
            object::Building* getRandomShop();
            bool contains(const object::Building* building) const;
            bool isInsideShop(const math::Vector2& position) const;
            bool removeShop(const object::Building* building);
            void update(float dt);
            void clearPeople();
            void reset();
            // std::unique_ptr<object::Building> transferPerson(size_t index);
    };
}
