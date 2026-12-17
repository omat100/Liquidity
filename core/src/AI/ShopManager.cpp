#include "ShopManager.hpp"

namespace ai {
    void ShopManager::addShop(std::unique_ptr<object::Building> person) {
        shops.push_back(std::move(person));
    }
    size_t ShopManager::getTotalShops() {
        return shops.size();
    }
    void ShopManager::reset() { shops.clear(); }
}
