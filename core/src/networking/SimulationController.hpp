#pragma once

#include <boost/json.hpp>
#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

#include "../AI/CrowdManager.hpp"
#include "../AI/ShopManager.hpp"
#include "../navigation/Restriced.hpp"
#include "../navigation/Road.hpp"
#include "../objects/People.hpp"
#include "../objects/Vehicle.hpp"

namespace object {
    class Building;
    class People;
}

namespace networking {
    class SimulationController {
    public:
        struct Response {
            std::string toSender;
            std::string toAll;
        };

        ~SimulationController();
        Response handleMessage(const std::string& text);
        std::string tick(float dt);
        std::string snapshotMessage();

    private:
        // this world's crowd and shops, the shops go first when it closes
        ai::CrowdManager crowd;
        ai::ShopManager shops;
        void activate();

        struct BuildingInfo {
            std::string id;
            std::string buildingType;
            std::string size;
            std::string label;
            object::Building* building = nullptr;
        };

        struct PathInfo {
            std::string id;
            float x1, z1, x2, z2, widthM;
        };

        struct OpenAreaInfo {
            std::string id;
            float x, z, widthM, lengthM;
        };

        struct ObstacleInfo {
            std::string id;
            float x, y, widthM, depthM;
            navigation::RestrictedZone zone = navigation::RestrictedZone::Free;
        };

        navigation::Road road;
        navigation::Road walkways; // road plus the way around every building, and around every zone for visitors
        navigation::Road staffWalkways; // the same, but staff may cross Staff Only zones
        float boundsWidth = 0.0f, boundsLength = 0.0f; // the venue, once simulation.bounds is known
        std::unordered_map<object::Building*, BuildingInfo> buildings;
        std::unordered_map<std::string, object::Building*> buildingById;
        std::unordered_map<std::string, object::People*> userById;
        std::vector<PathInfo> paths;
        std::vector<OpenAreaInfo> openAreas;
        std::vector<ObstacleInfo> obstacles;
        std::vector<std::unique_ptr<object::Vehicle>> vehicles; // parked outside the main gate
        std::vector<std::unique_ptr<object::People>> outside;  // walking between a vehicle and the gate

        std::string simulationStatus = "idle";
        std::uint64_t tickCount = 0;
        std::uint64_t seq = 0;
        std::uint64_t nextUserId = 1;
        std::uint64_t nextBuildingId = 1;
        std::uint64_t nextPathId = 1;
        std::uint64_t nextOpenAreaId = 1;

        void rebuildWalkways();
        boost::json::object snapshot() const;
        boost::json::array usersJson() const;
        boost::json::array vehiclesJson() const;
        object::Vehicle* findVehicle(const std::string& id) const;
        void updateVehicles(float dt);
        std::vector<const object::People*> visiblePeople() const;
        Response error(const std::string& requestId, const std::string& message) const;
        Response updated(const std::string& event, const std::string& requestId);
    };
}
