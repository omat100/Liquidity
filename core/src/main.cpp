#include <iostream>
#include "networking/WebSocketServer.hpp"
#include <memory>

#include "AI/CrowdManager.hpp"
#include "AI/ShopManager.hpp"
#include "navigation/Road.hpp"
#include "objects/Building.hpp"
#include "objects/People.hpp"

int main() {
//     navigation::Road road;
//     road.addNode({0.0f, 0.0f});
//     road.addNode({10.0f, 0.0f});
//     road.addNode({20.0f, 0.0f});
//     road.addEdge(0, 1);
//     road.addEdge(1, 2);
//
//     ai::ShopManager::getInstance().reset();
//     ai::ShopManager::getInstance().addShop(std::make_unique<object::Building>(
//         object::BuildingType::Stall,
//         math::Transform{{20.0f, 5.0f}, {0.0f, 0.0f}}));
//
//     ai::CrowdManager::getInstance().reset();
//     ai::CrowdManager::getInstance().addPerson(std::make_unique<object::People>(
//         math::Transform{{0.0f, 0.0f}, {0.0f, 0.0f}}));
//
//     ai::CrowdManager::getInstance().assignRandomShops(road);
//
//     for (int i = 0; i < 1000 && ai::CrowdManager::getInstance().getTotalPeople() > 0; ++i) {
//         ai::CrowdManager::getInstance().update(0.1f);
//     }
//
//     std::cout << "People remaining in crowd: "
//               << ai::CrowdManager::getInstance().getTotalPeople() << std::endl;

    networking::WebSocketServer server(8080);
    server.run();
    return 0;
}
