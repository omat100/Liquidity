cmake_minimum_required(VERSION 3.16)

project(WinterHacks)

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release CACHE STRING "Build type" FORCE)
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)
find_package(Boost 1.75 REQUIRED COMPONENTS json)

add_executable(WinterHacks
    src/main.cpp
    src/AI/CrowdManager.cpp
    src/AI/ShopManager.cpp
    src/math/Vector2.cpp
    src/navigation/Navigation.cpp
    src/navigation/Road.cpp
    src/objects/Building.cpp
    src/objects/Object.cpp
    src/objects/People.cpp
    src/objects/Vehicle.cpp
    src/networking/WebSocketServer.cpp
    src/networking/SimulationController.cpp
    src/networking/Json.cpp
)

target_link_libraries(WinterHacks PRIVATE Threads::Threads Boost::boost Boost::json)
