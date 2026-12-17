#include "ShopManager.hpp"

#include <random>

namespace ai {
    void ShopManager::addShop(std::unique_ptr<object::Building> person) {
        shops.push_back(std::move(person));
    }
    size_t ShopManager::getTotalShops() {
        return shops.size();
    }
    object::Building* ShopManager::getRandomShop() {
        if (shops.empty()) return nullptr;

        static std::mt19937 rng(std::random_device{}());
        std::uniform_int_distribution<size_t> dist(0, shops.size() - 1);
        return shops[dist(rng)].get();
    }
    bool ShopManager::contains(const object::Building* building) const {
        if (!building) return false;

        for (const auto& shop : shops) {
            if (shop.get() == building) return true;
        }
        return false;
    }
    bool ShopManager::removeShop(const object::Building* building) {
        for (auto it = shops.begin(); it != shops.end(); ++it) {
            if (it->get() == building) {
                shops.erase(it);
                return true;
            }
        }
        return false;
    }
    void ShopManager::update(float dt) {
        for (const auto& shop : shops) shop->update(dt);
    }
    void ShopManager::clearPeople() {
        for (const auto& shop : shops) shop->clear();
    }
    void ShopManager::reset() { shops.clear(); }
}
