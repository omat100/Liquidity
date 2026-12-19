cmake_minimum_required(VERSION 3.16)

project(WinterHacks LANGUAGES CXX)

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release CACHE STRING "Build type" FORCE)
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)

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

target_link_libraries(WinterHacks PRIVATE Threads::Threads)

if(WIN32)
    # ---------- Windows: prebuilt Boost built with b2 ----------
    # Pass the path on the command line or in CMakePresets.json:
    #   cmake .. -DBOOST_ROOT=C:/Users/Ayush/Downloads/boost_1_93_0
    set(BOOST_ROOT "" CACHE PATH "Path to the Boost folder built with b2 (contains stage/lib)")

    if(NOT BOOST_ROOT)
        message(FATAL_ERROR
            "BOOST_ROOT is not set. On Windows, pass the Boost folder, for example:\n"
            "  cmake .. -DBOOST_ROOT=C:/Users/Ayush/Downloads/boost_1_93_0")
    endif()

    set(BOOST_LIB_DIR "${BOOST_ROOT}/stage/lib")

    file(GLOB BOOST_JSON_LIB      "${BOOST_LIB_DIR}/libboost_json*.lib")
    file(GLOB BOOST_CHARCONV_LIB  "${BOOST_LIB_DIR}/libboost_charconv*.lib")
    file(GLOB BOOST_CONTAINER_LIB "${BOOST_LIB_DIR}/libboost_container*.lib")

    if(NOT BOOST_JSON_LIB OR NOT BOOST_CHARCONV_LIB)
        message(FATAL_ERROR
            "Boost json/charconv libraries not found in ${BOOST_LIB_DIR}. "
            "Run b2 with --with-json --with-charconv.")
    endif()

    target_include_directories(WinterHacks PRIVATE "${BOOST_ROOT}")

    # Stop Boost from requesting libraries by name via #pragma comment(lib)
    target_compile_definitions(WinterHacks PRIVATE BOOST_ALL_NO_LIB)

    # Large object files from heavy Boost headers
    target_compile_options(WinterHacks PRIVATE /bigobj)

    target_link_libraries(WinterHacks PRIVATE
        ${BOOST_JSON_LIB}
        ${BOOST_CHARCONV_LIB}
        ${BOOST_CONTAINER_LIB}
    )
else()
    # ---------- Linux (and macOS): system Boost ----------
    # Install with: sudo apt install libboost-json-dev
    find_package(Boost 1.75 REQUIRED CONFIG COMPONENTS json)
    target_link_libraries(WinterHacks PRIVATE Boost::json)
endif()