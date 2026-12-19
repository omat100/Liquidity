#include "ShopManager.hpp"

#include <random>

namespace ai {
    ShopManager* ShopManager::current = nullptr;

    void ShopManager::addShop(std::unique_ptr<object::Building> person) {
        shops.push_back(std::move(person));
    }
    size_t ShopManager::getTotalShops() {
        return shops.size();
    }
    object::Building* ShopManager::getRandomShop() {
        if (shops.empty()) return nullptr;

        static std::mt19937 rng(std::random_device{}());
        std::vector<object::Building*> open;
        for (const auto& shop : shops) {
            if (shop->hasSpace()) open.push_back(shop.get());
        }
        if (open.empty()) {
            for (const auto& shop : shops) {
                if (shop->isOpen()) open.push_back(shop.get());
            }
        }
        if (open.empty()) return nullptr;
        std::uniform_int_distribution<size_t> dist(0, open.size() - 1);
        return open[dist(rng)];
    }
    bool ShopManager::contains(const object::Building* building) const {
        if (!building) return false;

        for (const auto& shop : shops) {
            if (shop.get() == building) return true;
        }
        return false;
    }
    bool ShopManager::isInsideShop(const math::Vector2& position) const {
        for (const auto& shop : shops) {
            if (shop->getSize() != object::Size::ultraLarge && shop->isInside(position)) return true;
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
    void ShopManager::releaseAllPeople() {
        for (const auto& shop : shops) shop->releaseAll();
    }
    void ShopManager::reset() { shops.clear(); }
}
