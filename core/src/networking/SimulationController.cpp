#include "SimulationController.hpp"

#include "../AI/CrowdManager.hpp"
#include "../AI/ShopManager.hpp"
#include "../objects/Building.hpp"
#include "../objects/People.hpp"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <cstdio>
#include <exception>
#include <memory>
#include <random>

namespace networking {
    namespace {
        void appendUInt(std::string& out, std::uint64_t value) {
            char buffer[24];
            auto result = std::to_chars(buffer, buffer + sizeof(buffer), value);
            out.append(buffer, result.ptr);
        }

        void appendFloat(std::string& out, float value) {
            if (!std::isfinite(value)) {
                out.push_back('0');
                return;
            }
            char buffer[32];
            auto result = std::to_chars(buffer, buffer + sizeof(buffer), value,
                                        std::chars_format::fixed, 3);
            if (result.ec != std::errc()) {
                out.push_back('0');
                return;
            }
            size_t length = static_cast<size_t>(result.ptr - buffer);
            while (length > 1 && buffer[length - 1] == '0') --length;
            if (length > 1 && buffer[length - 1] == '.') --length;
            if (length == 2 && buffer[0] == '-' && buffer[1] == '0') {
                out.push_back('0');
                return;
            }
            out.append(buffer, length);
        }

        void appendJsonString(std::string& out, const std::string& value) {
            out.push_back('"');
            for (unsigned char character : value) {
                switch (character) {
                    case '"': out += "\\\""; break;
                    case '\\': out += "\\\\"; break;
                    case '\b': out += "\\b"; break;
                    case '\f': out += "\\f"; break;
                    case '\n': out += "\\n"; break;
                    case '\r': out += "\\r"; break;
                    case '\t': out += "\\t"; break;
                    default:
                        if (character < 0x20) {
                            char buffer[7];
                            std::snprintf(buffer, sizeof(buffer), "\\u%04x",
                                          static_cast<unsigned>(character));
                            out += buffer;
                        } else {
                            out.push_back(static_cast<char>(character));
                        }
                }
            }
            out.push_back('"');
        }

        bool boolOr(const boost::json::object& object, const char* key, bool fallback) {
            auto it = object.find(key);
            return it != object.end() && it->value().is_bool() ? it->value().as_bool() : fallback;
        }

        double numberOr(const boost::json::object& object, const char* key, double fallback) {
            auto it = object.find(key);
            if (it == object.end()) return fallback;
            const auto& value = it->value();
            if (value.is_double()) return value.as_double();
            if (value.is_int64()) return static_cast<double>(value.as_int64());
            if (value.is_uint64()) return static_cast<double>(value.as_uint64());
            return fallback;
        }

        std::string stringOr(const boost::json::object& object, const char* key, const std::string& fallback = "") {
            auto it = object.find(key);
            if (it == object.end() || !it->value().is_string()) return fallback;
            return std::string(it->value().as_string().c_str());
        }

        object::Size parseSize(const std::string& name) {
            if (name == "small") return object::Size::small;
            if (name == "large") return object::Size::large;
            if (name == "ultraLarge") return object::Size::ultraLarge;
            return object::Size::medium;
        }

        float randomSpeed() {
            static std::mt19937 rng(std::random_device{}());
            std::uniform_real_distribution<float> dist(0.9f, 1.8f);
            return dist(rng);
        }
    }

    // getInstance() hands out this world's crowd and shops from now on
    void SimulationController::activate() {
        ai::CrowdManager::current = &crowd;
        ai::ShopManager::current = &shops;
        crowd.setStaffRoad(&staffWalkways);
    }

    SimulationController::~SimulationController() {
        activate();
    }

    std::string SimulationController::snapshotMessage() {
        activate();
        boost::json::object message;
        message["type"] = "state.snapshot";
        message["seq"] = seq;
        message["state"] = snapshot();
        return boost::json::serialize(message);
    }

    SimulationController::Response SimulationController::error(const std::string& requestId, const std::string& message) const {
        boost::json::object response;
        response["type"] = "error";
        response["message"] = message;
        if (!requestId.empty()) response["requestId"] = requestId;
        return {boost::json::serialize(response), ""};
    }

    SimulationController::Response SimulationController::updated(const std::string& event, const std::string& requestId) {
        ++seq;
        if (event.rfind("building.", 0) == 0 || event.rfind("road.", 0) == 0 ||
            event.rfind("obstacle.", 0) == 0) {
            rebuildWalkways();
            ai::CrowdManager::getInstance().reroute(walkways);
        }
        boost::json::object message;
        message["type"] = "state.updated";
        message["seq"] = seq;
        message["event"] = event;
        message["state"] = snapshot();
        if (!requestId.empty()) message["requestId"] = requestId;
        return {"", boost::json::serialize(message)};
    }

    void SimulationController::rebuildWalkways() {
        const float margin = object::Building::margin;
        walkways = road;
        staffWalkways = road;
        const auto block = [this](math::Vector2 min, math::Vector2 max, bool forStaff) {
            walkways.addBlock(min, max);
            if (forStaff) staffWalkways.addBlock(min, max);
        };
        for (const auto& pair : buildings) {
            const object::Building* building = pair.first;
            const math::Vector2 position = building->getPosition();
            const math::Vector2 half{building->getWidth() / 2.0f + margin, building->getDepth() / 2.0f + margin};
            block(position - half, position + half, true);
            if (building->getSize() == object::Size::ultraLarge) continue;

            const float gap = object::Building::lineGap;
            block(building->getExit() + math::Vector2{gap - margin, -0.6f},
                  building->getEntrance() + math::Vector2{margin - gap, 0.6f}, true);
        }
        std::vector<navigation::Block> visitorZones, staffZones;
        for (const auto& obstacle : obstacles) {
            const math::Vector2 position{obstacle.x, obstacle.y};
            const math::Vector2 half{obstacle.widthM / 2.0f + margin, obstacle.depthM / 2.0f + margin};
            const bool staffToo = obstacle.zone != navigation::RestrictedZone::StaffOnly;
            block(position - half, position + half, staffToo);
            if (obstacle.zone == navigation::RestrictedZone::Free) continue;
            // the zone itself, without the margin, is where people may not stand
            const math::Vector2 inner{obstacle.widthM / 2.0f, obstacle.depthM / 2.0f};
            visitorZones.push_back({position - inner, position + inner});
            if (staffToo) staffZones.push_back({position - inner, position + inner});
        }
        if (boundsWidth > 0.0f && boundsLength > 0.0f) {
            // a strip just outside every side of the venue
            const float out = 1000.0f; // deep, so the nearest free ground is always back inside
            const navigation::Block sides[] = {
                {{-out, -out}, {boundsWidth + out, 0.0f}}, {{-out, boundsLength}, {boundsWidth + out, boundsLength + out}},
                {{-out, 0.0f}, {0.0f, boundsLength}}, {{boundsWidth, 0.0f}, {boundsWidth + out, boundsLength}}};
            for (const auto& side : sides) {
                block(side.min, side.max, true);
                visitorZones.push_back(side);
                staffZones.push_back(side);
            }
        }
        crowd.setZones(std::move(visitorZones), std::move(staffZones));
        walkways.connectBlocks();
        staffWalkways.connectBlocks();
    }

    std::vector<const object::People*> SimulationController::visiblePeople() const {
        std::vector<const object::People*> visible;
        for (const auto& person : outside) visible.push_back(person.get());
        for (const auto& person : ai::CrowdManager::getInstance().getPeople()) {
            if (person) visible.push_back(person.get());
        }
        for (const auto& pair : buildings) {
            if (pair.first->getSize() == object::Size::ultraLarge) continue;
            for (const auto& person : pair.first->getQueue()) visible.push_back(person.get());
        }
        return visible;
    }

    boost::json::array SimulationController::usersJson() const {
        boost::json::array users;

        for (const object::People* person : visiblePeople()) {
            boost::json::object entry;
            entry["id"] = person->getId();
            entry["x"] = person->getPosition().x;
            entry["y"] = person->getPosition().y;

            object::Building* target = person->getTarget();
            if (target) {
                auto buildingIt = buildings.find(target);
                if (buildingIt != buildings.end()) {
                    entry["targetBuildingId"] = buildingIt->second.id;
                } else {
                    entry["targetBuildingId"] = nullptr;
                }
                entry["state"] = person->hasArrived() ? "arrived" : "moving";
            } else {
                entry["targetBuildingId"] = nullptr;
                entry["state"] = person->isLeaving() ? "leaving" : "idle";
            }
            users.push_back(std::move(entry));
        }
        return users;
    }

    boost::json::array SimulationController::vehiclesJson() const {
        boost::json::array list;
        for (const auto& vehicle : vehicles) {
            boost::json::object entry;
            entry["id"] = vehicle->getId();
            entry["model"] = vehicle->getModel();
            entry["x"] = vehicle->getPosition().x;
            entry["y"] = vehicle->getPosition().y;
            entry["heading"] = vehicle->getHeading();
            entry["state"] = vehicle->stateName();
            entry["waiting"] = vehicle->getWaiting();
            list.push_back(std::move(entry));
        }
        return list;
    }

    object::Vehicle* SimulationController::findVehicle(const std::string& id) const {
        for (const auto& vehicle : vehicles) {
            if (vehicle->getId() == id) return vehicle.get();
        }
        return nullptr;
    }

    // vehicles drive, groups get out, and people outside walk to the gate or back to their vehicle
    void SimulationController::updateVehicles(float dt) {
        auto& crowd = ai::CrowdManager::getInstance();
        for (const auto& vehicle : vehicles) {
            // a moving car keeps its distance from the car in front of it
            bool blocked = false;
            const math::Vector2 forward = vehicle->direction();
            bool earlier = true; // cars that came in on the same spot go one after another
            for (const auto& other : vehicles) {
                if (other == vehicle) {
                    earlier = false;
                    continue;
                }
                if (!vehicle->isMoving()) continue;
                const math::Vector2 offset = other->getPosition() - vehicle->getPosition();
                const float ahead = offset.x * forward.x + offset.y * forward.y;
                const float beside = std::fabs(offset.x * forward.y - offset.y * forward.x);
                const bool inFront = ahead > 0.01f || (math::magnitude(offset) < 0.01f && earlier);
                if (inFront && ahead < 5.5f && beside < 1.6f) blocked = true;
            }
            vehicle->update(dt, blocked);
            if (crowd.needEmOut() && vehicle->getState() == object::Vehicle::State::Parked) vehicle->stopDropping();
            if (!vehicle->dropOff(dt)) continue;
            const math::Vector2 gate = vehicle->getGate();
            const math::Vector2 door = vehicle->door();
            auto person = std::make_unique<object::People>(math::Transform{door, {0.0f, 0.0f}});
            person->setId(vehicle->nextPassengerId());
            person->setVehicleId(vehicle->getId());
            person->setSpeed(randomSpeed());
            // out between the cars to the sidewalk, along it to the gate
            person->followRoute({vehicle->sidewalk(door.y), vehicle->sidewalk(gate.y + 3.0f), gate});
            userById[person->getId()] = person.get();
            outside.push_back(std::move(person));
        }

        for (size_t i = outside.size(); i-- > 0;) {
            object::People* person = outside[i].get();
            person->update(dt);
            if (!person->hasArrived()) continue;
            object::Vehicle* vehicle = findVehicle(person->getVehicleId());
            if (!person->isLeaving() && crowd.needEmOut() && vehicle) {
                // everyone is being sent out, straight back to the car
                const float back = vehicle->getGate().y + 3.0f;
                person->leaveBy({vehicle->sidewalk(back), vehicle->sidewalk(vehicle->door().y), vehicle->door()});
                continue;
            }
            auto taken = std::move(outside[i]);
            outside.erase(outside.begin() + i);
            if (!person->isLeaving()) {
                // through the gate, from here on the crowd walks them around
                person->setPosition(walkways.getNearestFree(person->getPosition()));
                crowd.addPerson(std::move(taken));
                continue;
            }
            userById.erase(person->getId());
            if (vehicle) vehicle->boarded();
        }

        for (size_t i = vehicles.size(); i-- > 0;) {
            if (vehicles[i]->getState() == object::Vehicle::State::Gone) vehicles.erase(vehicles.begin() + i);
        }
    }

    boost::json::object SimulationController::snapshot() const {
        boost::json::object state;
        state["users"] = usersJson();
        state["vehicles"] = vehiclesJson();

        boost::json::object roadObject;
        boost::json::array nodes;
        for (const auto& node : road.getNodes()) {
            boost::json::object entry;
            entry["id"] = node.id;
            entry["x"] = node.position.x;
            entry["y"] = node.position.y;
            nodes.push_back(std::move(entry));
        }
        boost::json::array edges;
        for (const auto& edge : road.getEdges()) {
            boost::json::object entry;
            entry["from"] = edge.from;
            entry["to"] = edge.to;
            entry["distance"] = edge.distance;
            edges.push_back(std::move(entry));
        }
        roadObject["nodes"] = std::move(nodes);
        roadObject["edges"] = std::move(edges);
        state["road"] = std::move(roadObject);

        boost::json::array buildingArray;
        for (const auto& pair : buildings) {
            const BuildingInfo& info = pair.second;
            boost::json::object entry;
            entry["id"] = info.id;
            entry["buildingType"] = info.buildingType;
            entry["size"] = info.size;
            entry["label"] = info.label;
            entry["x"] = info.building->getPosition().x;
            entry["y"] = info.building->getPosition().y;
            entry["served"] = info.building->getServed();
            entry["open"] = info.building->isOpen();
            buildingArray.push_back(std::move(entry));
        }
        state["buildings"] = std::move(buildingArray);

        boost::json::array pathArray;
        for (const auto& path : paths) {
            boost::json::object entry;
            entry["id"] = path.id;
            entry["kind"] = "Path";
            entry["x1"] = path.x1;
            entry["z1"] = path.z1;
            entry["x2"] = path.x2;
            entry["z2"] = path.z2;
            entry["widthM"] = path.widthM;
            pathArray.push_back(std::move(entry));
        }
        state["paths"] = std::move(pathArray);

        boost::json::array areaArray;
        for (const auto& area : openAreas) {
            boost::json::object entry;
            entry["id"] = area.id;
            entry["kind"] = "OpenArea";
            entry["x"] = area.x;
            entry["z"] = area.z;
            entry["widthM"] = area.widthM;
            entry["lengthM"] = area.lengthM;
            areaArray.push_back(std::move(entry));
        }
        state["openAreas"] = std::move(areaArray);

        // raise when a page needs something an older server can't do
        state["version"] = 4;

        boost::json::array obstacleArray;
        for (const auto& obstacle : obstacles) {
            boost::json::object entry;
            entry["id"] = obstacle.id;
            entry["x"] = obstacle.x;
            entry["y"] = obstacle.y;
            entry["widthM"] = obstacle.widthM;
            entry["depthM"] = obstacle.depthM;
            entry["zone"] = obstacle.zone == navigation::RestrictedZone::NoEntry ? "noEntry"
                : obstacle.zone == navigation::RestrictedZone::StaffOnly ? "staffOnly" : "free";
            obstacleArray.push_back(std::move(entry));
        }
        state["obstacles"] = std::move(obstacleArray);

        boost::json::object simulation;
        simulation["status"] = simulationStatus;
        simulation["tick"] = tickCount;
        state["simulation"] = std::move(simulation);

        return state;
    }

    std::string SimulationController::tick(float dt) {
        activate();
        if (simulationStatus != "running") return "";
        ai::ShopManager::getInstance().update(dt);
        updateVehicles(dt);
        ai::CrowdManager::getInstance().update(dt, walkways, visiblePeople());
        ai::CrowdManager::getInstance().assignRandomShops(walkways);
        // people who reached their gate have left the park
        auto& crowd = ai::CrowdManager::getInstance();
        for (size_t i = crowd.getPeople().size(); i-- > 0;) {
            const object::People* person = crowd.getPeople()[i].get();
            if (!person || !person->isLeaving() || !person->hasArrived()) continue;
            // those who came by car or bike walk back to it
            if (object::Vehicle* vehicle = findVehicle(person->getVehicleId())) {
                const math::Vector2 gate = vehicle->getGate();
                auto walker = crowd.transferPerson(i);
                walker->followRoute({vehicle->sidewalk(gate.y + 3.0f), vehicle->sidewalk(vehicle->door().y), vehicle->door()});
                outside.push_back(std::move(walker));
                continue;
            }
            userById.erase(person->getId());
            crowd.transferPerson(i);
        }
        const auto people = visiblePeople();
        ++tickCount;
        ++seq;

        std::string message;
        message.reserve(128 + people.size() * 64);
        message += "{\"type\":\"simulation.tick\",\"seq\":";
        appendUInt(message, seq);
        message += ",\"tick\":";
        appendUInt(message, tickCount);
        message += ",\"users\":[";

        bool first = true;
        for (const object::People* person : people) {
            if (!first) message.push_back(',');
            first = false;

            message += "{\"id\":";
            appendJsonString(message, person->getId());
            message += ",\"x\":";
            appendFloat(message, person->getPosition().x);
            message += ",\"y\":";
            appendFloat(message, person->getPosition().y);

            object::Building* target = person->getTarget();
            message += ",\"targetBuildingId\":";
            if (target) {
                auto buildingIt = buildings.find(target);
                if (buildingIt != buildings.end()) {
                    appendJsonString(message, buildingIt->second.id);
                } else {
                    message += "null";
                }
            } else {
                message += "null";
            }

            message += ",\"state\":";
            if (target) {
                message += person->hasArrived() ? "\"arrived\"" : "\"moving\"";
            } else if (person->isLeaving()) {
                message += "\"leaving\"";
            } else {
                message += "\"idle\"";
            }
            message.push_back('}');
        }
        message += "],\"vehicles\":[";
        first = true;
        for (const auto& vehicle : vehicles) {
            if (!first) message.push_back(',');
            first = false;
            message += "{\"id\":";
            appendJsonString(message, vehicle->getId());
            message += ",\"model\":";
            appendJsonString(message, vehicle->getModel());
            message += ",\"x\":";
            appendFloat(message, vehicle->getPosition().x);
            message += ",\"y\":";
            appendFloat(message, vehicle->getPosition().y);
            message += ",\"heading\":";
            appendFloat(message, vehicle->getHeading());
            message += ",\"state\":\"";
            message += vehicle->stateName();
            message += "\",\"waiting\":";
            appendUInt(message, static_cast<std::uint64_t>(vehicle->getWaiting()));
            message.push_back('}');
        }
        message += "],\"served\":{";
        first = true;
        for (const auto& pair : buildings) {
            if (!first) message.push_back(',');
            first = false;
            appendJsonString(message, pair.second.id);
            message.push_back(':');
            appendUInt(message, pair.first->getServed());
        }
        message += "}}";
        return message;
    }

    SimulationController::Response SimulationController::handleMessage(const std::string& text) {
        activate();
        std::string requestId;
        try {
            boost::json::value parsed = boost::json::parse(text);
            if (!parsed.is_object()) return error("", "Message must be a JSON object");
            const auto& message = parsed.as_object();

            auto typeIt = message.find("type");
            if (typeIt == message.end() || !typeIt->value().is_string()) {
                return error("", "Missing message type");
            }
            const std::string type(typeIt->value().as_string().c_str());

            auto requestIt = message.find("requestId");
            if (requestIt != message.end() && requestIt->value().is_string()) {
                requestId = std::string(requestIt->value().as_string().c_str());
            }

            const boost::json::object* payload = nullptr;
            auto payloadIt = message.find("payload");
            if (payloadIt != message.end() && payloadIt->value().is_object()) {
                payload = &payloadIt->value().as_object();
            }

            if (type == "state.get") {
                return {snapshotMessage(), ""};
            }
            if (type == "ping") {
                boost::json::object pong;
                pong["type"] = "pong";
                if (!requestId.empty()) pong["requestId"] = requestId;
                return {boost::json::serialize(pong), ""};
            }
            if (type == "road.clear") {
                road.clear();
                return updated("road.clear", requestId);
            }
            if (type == "simulation.start") {
                simulationStatus = "running";
                return updated("simulation.start", requestId);
            }
            if (type == "simulation.pause") {
                simulationStatus = "paused";
                return updated("simulation.pause", requestId);
            }
            if (type == "simulation.bounds") {
                if (!payload) return error(requestId, "Missing payload object");
                boundsWidth = static_cast<float>(numberOr(*payload, "width", 0.0));
                boundsLength = static_cast<float>(numberOr(*payload, "length", 0.0));
                rebuildWalkways();
                ai::CrowdManager::getInstance().reroute(walkways);
                return updated("simulation.bounds", requestId);
            }
            if (type == "simulation.reset") {
                ai::CrowdManager::getInstance().reset();
                ai::ShopManager::getInstance().clearPeople();
                userById.clear();
                vehicles.clear();
                outside.clear();
                simulationStatus = "idle";
                tickCount = 0;
                return updated("simulation.reset", requestId);
            }

            if (type == "user.letEmIn") {
                ai::CrowdManager::getInstance().needEmOut(false);
                return updated("user.letEmIn", requestId);
            }

            if (!payload) return error(requestId, "Missing payload object");

            if (type == "vehicle.add") {
                if (ai::CrowdManager::getInstance().needEmOut()) return updated("vehicle.add", requestId);
                std::string id = stringOr(*payload, "id");
                if (id.empty()) id = "vehicle-" + std::to_string(nextUserId++);
                else if (findVehicle(id)) return error(requestId, "Vehicle id already exists");
                const math::Vector2 spot{static_cast<float>(numberOr(*payload, "x", 0.0)),
                                         static_cast<float>(numberOr(*payload, "y", 0.0))};
                const math::Vector2 gate{static_cast<float>(numberOr(*payload, "gateX", 0.0)),
                                         static_cast<float>(numberOr(*payload, "gateY", 0.0))};
                const int passengers = std::max(1, static_cast<int>(numberOr(*payload, "passengers", 1)));
                auto vehicle = std::make_unique<object::Vehicle>(
                    id, stringOr(*payload, "model"), spot, walkways.getNearestFree(gate), passengers);
                // join the back of the line of cars still coming up the road
                math::Vector2 start = vehicle->getPosition();
                for (const auto& other : vehicles) {
                    const math::Vector2 at = other->getPosition();
                    if (std::fabs(at.x - start.x) < 0.5f && at.y > start.y - 6.0f) start.y = at.y + 6.0f;
                }
                vehicle->setPosition(start);
                vehicles.push_back(std::move(vehicle));
                return updated("vehicle.add", requestId);
            }

            if (type == "user.add") {
                if (ai::CrowdManager::getInstance().needEmOut()) return updated("user.add", requestId);
                std::string id = stringOr(*payload, "id");
                if (id.empty()) id = "user-" + std::to_string(nextUserId++);
                else if (userById.count(id)) return error(requestId, "User id already exists");

                const double x = numberOr(*payload, "x", 0.0);
                const double y = numberOr(*payload, "y", 0.0);
                const bool staff = boolOr(*payload, "staff", false);
                const navigation::Road& way = staff ? staffWalkways : walkways;
                auto person = std::make_unique<object::People>(
                    math::Transform{way.getNearestFree({static_cast<float>(x), static_cast<float>(y)}), {0.0f, 0.0f}});
                object::People* pointer = person.get();
                pointer->setId(id);
                pointer->setSpeed(randomSpeed());
                pointer->setStaff(staff);
                ai::CrowdManager::getInstance().addPerson(std::move(person));
                userById[id] = pointer;
                return updated("user.add", requestId);
            }

            if (type == "user.update") {
                const std::string id = stringOr(*payload, "userId", stringOr(*payload, "id"));
                auto it = userById.find(id);
                if (it == userById.end()) return error(requestId, "User not found");
                object::People* person = it->second;
                const auto& people = ai::CrowdManager::getInstance().getPeople();
                bool found = false;
                for (const auto& entry : people) {
                    if (entry.get() == person) { found = true; break; }
                }
                if (!found) return error(requestId, "User is not in the crowd");
                math::Vector2 position = person->getPosition();
                if (payload->contains("x")) position.x = static_cast<float>(numberOr(*payload, "x", position.x));
                if (payload->contains("y")) position.y = static_cast<float>(numberOr(*payload, "y", position.y));
                person->setPosition(position);
                return updated("user.update", requestId);
            }

            if (type == "user.remove") {
                const std::string id = stringOr(*payload, "userId", stringOr(*payload, "id"));
                auto it = userById.find(id);
                if (it == userById.end()) return error(requestId, "User not found");
                object::People* person = it->second;
                const auto& people = ai::CrowdManager::getInstance().getPeople();
                size_t index = people.size();
                for (size_t i = 0; i < people.size(); ++i) {
                    if (people[i].get() == person) { index = i; break; }
                }
                if (index == people.size()) return error(requestId, "User is not in the crowd");
                ai::CrowdManager::getInstance().transferPerson(index);
                userById.erase(it);
                return updated("user.remove", requestId);
            }

            if (type == "user.leave") {
                const std::string id = stringOr(*payload, "userId", stringOr(*payload, "id"));
                auto it = userById.find(id);
                if (it == userById.end()) return error(requestId, "User not found");
                const auto& people = ai::CrowdManager::getInstance().getPeople();
                size_t index = people.size();
                for (size_t i = 0; i < people.size(); ++i) {
                    if (people[i].get() == it->second) { index = i; break; }
                }
                if (index == people.size()) return error(requestId, "User is not in the crowd");
                const math::Vector2 gate{static_cast<float>(numberOr(*payload, "x", 0.0)),
                                         static_cast<float>(numberOr(*payload, "y", 0.0))};
                ai::CrowdManager::getInstance().sendOut(index, walkways.getNearestFree(gate), walkways);
                return updated("user.leave", requestId);
            }

            if (type == "user.allLeave"){
                ai::ShopManager::getInstance().releaseAllPeople();
                ai::CrowdManager::getInstance().needEmOut(true);
                const math::Vector2 gate{static_cast<float>(numberOr(*payload, "x", 0.0)),
                                         static_cast<float>(numberOr(*payload, "y", 0.0))};
                const size_t total = ai::CrowdManager::getInstance().getTotalPeople();
                for(size_t i = 0; i < total; i++){
                    ai::CrowdManager::getInstance().sendOut(i, walkways.getNearestFree(gate), walkways);
                }
                return updated("user.allLeave", requestId);
            }

            if (type == "user.assignShop") {
                const std::string id = stringOr(*payload, "userId", stringOr(*payload, "id"));
                auto userIt = userById.find(id);
                if (userIt == userById.end()) return error(requestId, "User not found");
                object::People* person = userIt->second;
                const auto& people = ai::CrowdManager::getInstance().getPeople();
                size_t index = people.size();
                for (size_t i = 0; i < people.size(); ++i) {
                    if (people[i].get() == person) { index = i; break; }
                }
                if (index == people.size()) return error(requestId, "User is not in the crowd");

                const std::string buildingId = stringOr(*payload, "buildingId");
                if (!buildingId.empty()) {
                    auto buildingIt = buildingById.find(buildingId);
                    if (buildingIt == buildingById.end()) return error(requestId, "Building not found");
                    ai::CrowdManager::getInstance().assignShop(index, buildingIt->second, walkways);
                } else {
                    if (ai::ShopManager::getInstance().getTotalShops() == 0) {
                        return error(requestId, "No buildings available");
                    }
                    ai::CrowdManager::getInstance().assignRandomShop(index, walkways);
                }
                return updated("user.assignShop", requestId);
            }

            if (type == "road.addNode") {
                road.addNode({static_cast<float>(numberOr(*payload, "x", 0.0)),
                              static_cast<float>(numberOr(*payload, "y", 0.0))});
                return updated("road.addNode", requestId);
            }

            if (type == "road.addEdge") {
                const double fromValue = numberOr(*payload, "from", -1.0);
                const double toValue = numberOr(*payload, "to", -1.0);
                if (fromValue < 0 || toValue < 0) return error(requestId, "Invalid edge nodes");
                const size_t from = static_cast<size_t>(fromValue);
                const size_t to = static_cast<size_t>(toValue);
                if (from >= road.getNodes().size() || to >= road.getNodes().size()) {
                    return error(requestId, "Edge node out of range");
                }
                road.addEdge(from, to);
                return updated("road.addEdge", requestId);
            }

            if (type == "road.removeEdge") {
                const size_t from = static_cast<size_t>(numberOr(*payload, "from", -1.0));
                const size_t to = static_cast<size_t>(numberOr(*payload, "to", -1.0));
                if (!road.removeEdge(from, to)) return error(requestId, "Edge not found");
                return updated("road.removeEdge", requestId);
            }

            if (type == "road.removeNode") {
                const size_t id = static_cast<size_t>(numberOr(*payload, "id", -1.0));
                if (!road.removeNode(id)) return error(requestId, "Node not found");
                return updated("road.removeNode", requestId);
            }

            if (type == "building.add") {
                std::string id = stringOr(*payload, "id");
                if (id.empty()) id = "building-" + std::to_string(nextBuildingId++);
                else if (buildingById.count(id)) return error(requestId, "Building id already exists");

                const std::string typeName = stringOr(*payload, "buildingType", stringOr(*payload, "type", "Stall"));
                object::BuildingType buildingType = object::BuildingType::Stall;
                if (typeName == "Stall" || typeName == "stall") buildingType = object::BuildingType::Stall;
                else if (typeName == "HeaterTent" || typeName == "heater_tent") buildingType = object::BuildingType::HeaterTent;
                else if (typeName == "Stage" || typeName == "stage") buildingType = object::BuildingType::Stage;
                else if (typeName == "Ride" || typeName == "ride") buildingType = object::BuildingType::Ride;
                else return error(requestId, "Invalid building type");

                const double x = numberOr(*payload, "x", 0.0);
                const double y = numberOr(*payload, "y", 0.0);
                auto building = std::make_unique<object::Building>(
                    buildingType,
                    math::Transform{{static_cast<float>(x), static_cast<float>(y)}, {0.0f, 0.0f}});
                object::Building* pointer = building.get();
                ai::ShopManager::getInstance().addShop(std::move(building));

                BuildingInfo info;
                info.id = id;
                info.buildingType = typeName;
                info.size = stringOr(*payload, "size", "medium");
                info.label = stringOr(*payload, "label", stringOr(*payload, "name", "Building"));
                info.building = pointer;
                pointer->setSize(parseSize(info.size));
                pointer->setFootprint(static_cast<float>(numberOr(*payload, "widthM", 5.0)),
                                      static_cast<float>(numberOr(*payload, "depthM", 4.0)));
                pointer->setOpen(boolOr(*payload, "open", true));
                buildings[pointer] = info;
                buildingById[id] = pointer;
                return updated("building.add", requestId);
            }

            if (type == "building.update") {
                const std::string id = stringOr(*payload, "id");
                auto buildingIt = buildingById.find(id);
                if (buildingIt == buildingById.end()) return error(requestId, "Building not found");
                object::Building* building = buildingIt->second;
                BuildingInfo& info = buildings[building];

                // the line can't follow a building that moves or grows
                if (payload->contains("x") || payload->contains("y") || payload->contains("size") || payload->contains("widthM")) {
                    building->releaseAll();
                }
                building->setFootprint(static_cast<float>(numberOr(*payload, "widthM", building->getWidth())),
                                       static_cast<float>(numberOr(*payload, "depthM", building->getDepth())));

                math::Vector2 position = building->getPosition();
                if (payload->contains("x") || payload->contains("y")) {
                    position.x = static_cast<float>(numberOr(*payload, "x", position.x));
                    position.y = static_cast<float>(numberOr(*payload, "y", position.y));
                    building->setPosition(position);
                }
                if (payload->contains("label")) info.label = stringOr(*payload, "label", info.label);
                if (payload->contains("size")) {
                    info.size = stringOr(*payload, "size", info.size);
                    building->setSize(parseSize(info.size));
                }
                if (payload->contains("open")) building->setOpen(boolOr(*payload, "open", true));
                return updated("building.update", requestId);
            }

            if (type == "building.remove") {
                const std::string id = stringOr(*payload, "id");
                auto buildingIt = buildingById.find(id);
                if (buildingIt == buildingById.end()) return error(requestId, "Building not found");
                object::Building* building = buildingIt->second;
                building->releaseAll();
                ai::ShopManager::getInstance().removeShop(building);
                buildings.erase(building);
                buildingById.erase(buildingIt);
                return updated("building.remove", requestId);
            }

            if (type == "obstacle.add") {
                ObstacleInfo obstacle;
                obstacle.id = stringOr(*payload, "id");
                if (obstacle.id.empty()) return error(requestId, "Missing obstacle id");
                for (const auto& other : obstacles) {
                    if (other.id == obstacle.id) return error(requestId, "Obstacle id already exists");
                }
                obstacle.x = static_cast<float>(numberOr(*payload, "x", 0.0));
                obstacle.y = static_cast<float>(numberOr(*payload, "y", 0.0));
                obstacle.widthM = static_cast<float>(numberOr(*payload, "widthM", 0.5));
                obstacle.depthM = static_cast<float>(numberOr(*payload, "depthM", 0.5));
                const std::string zone = stringOr(*payload, "zone", boolOr(*payload, "restricted", false) ? "noEntry" : "");
                if (zone == "noEntry") obstacle.zone = navigation::RestrictedZone::NoEntry;
                else if (zone == "staffOnly") obstacle.zone = navigation::RestrictedZone::StaffOnly;
                obstacles.push_back(obstacle);
                return updated("obstacle.add", requestId);
            }

            if (type == "obstacle.remove") {
                const std::string id = stringOr(*payload, "id");
                for (auto it = obstacles.begin(); it != obstacles.end(); ++it) {
                    if (it->id == id) {
                        obstacles.erase(it);
                        return updated("obstacle.remove", requestId);
                    }
                }
                return error(requestId, "Obstacle not found");
            }

            if (type == "path.add") {
                PathInfo path;
                path.id = stringOr(*payload, "id");
                if (path.id.empty()) path.id = "path-" + std::to_string(nextPathId++);
                path.x1 = static_cast<float>(numberOr(*payload, "x1", 0.0));
                path.z1 = static_cast<float>(numberOr(*payload, "z1", 0.0));
                path.x2 = static_cast<float>(numberOr(*payload, "x2", 0.0));
                path.z2 = static_cast<float>(numberOr(*payload, "z2", 0.0));
                path.widthM = static_cast<float>(numberOr(*payload, "widthM", 2.5));
                paths.push_back(path);
                return updated("path.add", requestId);
            }

            if (type == "path.remove") {
                const std::string id = stringOr(*payload, "id");
                for (auto it = paths.begin(); it != paths.end(); ++it) {
                    if (it->id == id) {
                        paths.erase(it);
                        return updated("path.remove", requestId);
                    }
                }
                return error(requestId, "Path not found");
            }

            if (type == "openArea.add") {
                OpenAreaInfo area;
                area.id = stringOr(*payload, "id");
                if (area.id.empty()) area.id = "open-" + std::to_string(nextOpenAreaId++);
                area.x = static_cast<float>(numberOr(*payload, "x", 0.0));
                area.z = static_cast<float>(numberOr(*payload, "z", 0.0));
                area.widthM = static_cast<float>(numberOr(*payload, "widthM", 1.0));
                area.lengthM = static_cast<float>(numberOr(*payload, "lengthM", 1.0));
                openAreas.push_back(area);
                return updated("openArea.add", requestId);
            }

            if (type == "openArea.remove" || type == "zone.remove") {
                const std::string id = stringOr(*payload, "id");
                for (auto it = openAreas.begin(); it != openAreas.end(); ++it) {
                    if (it->id == id) {
                        openAreas.erase(it);
                        return updated("openArea.remove", requestId);
                    }
                }
                if (type == "zone.remove") {
                    for (auto it = paths.begin(); it != paths.end(); ++it) {
                        if (it->id == id) {
                            paths.erase(it);
                            return updated("path.remove", requestId);
                        }
                    }
                }
                return error(requestId, "Zone not found");
            }

            return error(requestId, "Unknown message type: " + type);
        } catch (const std::exception& exception) {
            return error(requestId, std::string("Invalid message: ") + exception.what());
        }
    }
}
