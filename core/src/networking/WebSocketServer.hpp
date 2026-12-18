#pragma once

#include <boost/asio.hpp>
#include <boost/beast.hpp>
#include <chrono>
#include <cstdint>
#include <memory>
#include <mutex>
#include <set>
#include <string>

#include "SimulationController.hpp"

namespace networking {
    namespace asio = boost::asio;
    namespace beast = boost::beast;
    namespace websocket = beast::websocket;
    using tcp = asio::ip::tcp;
    using SharedMessage = std::shared_ptr<const std::string>;

    class WebSocketServer {
    public:
        explicit WebSocketServer(std::uint16_t port, unsigned tickMs = 33, const std::string& host = "0.0.0.0");
        void run();

    private:
        class Session;

        asio::io_context ioContext;
        asio::strand<asio::io_context::executor_type> stateStrand;
        tcp::acceptor acceptor;
        asio::steady_timer tickTimer;
        std::chrono::steady_clock::time_point lastTick;
        unsigned tickMs;
        SimulationController controller;
        std::mutex sessionsMutex;
        std::set<std::shared_ptr<Session>> sessions;

        void doAccept();
        void startTick();
        void broadcast(std::string message);
        void removeSession(const std::shared_ptr<Session>& session);
    };
}
