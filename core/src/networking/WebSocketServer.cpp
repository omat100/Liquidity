#include "WebSocketServer.hpp"

#include <algorithm>
#include <chrono>
#include <deque>
#include <iostream>
#include <thread>
#include <utility>
#include <vector>

namespace networking {
    class WebSocketServer::Session : public std::enable_shared_from_this<WebSocketServer::Session> {
    public:
        Session(tcp::socket socket, WebSocketServer& server)
            : strand(asio::make_strand(server.ioContext)),
              ws(std::move(socket)),
              server(server) {}

        void start() {
            auto self = shared_from_this();
            asio::post(strand, [self]() { self->doStart(); });
        }

        void send(SharedMessage message) {
            auto self = shared_from_this();
            asio::post(strand, [self, message = std::move(message)]() mutable {
                self->enqueue(std::move(message));
            });
        }

    private:
        static constexpr std::size_t maxQueuedMessages = 256;

        asio::strand<asio::io_context::executor_type> strand;
        websocket::stream<beast::tcp_stream> ws;
        beast::flat_buffer buffer;
        std::deque<SharedMessage> writeQueue;
        bool writing = false;
        bool closed = false;
        WebSocketServer& server;

        void doStart() {
            try {
                ws.set_option(websocket::stream_base::timeout::suggested(beast::role_type::server));
            } catch (const beast::system_error&) {
                close();
                return;
            }
            beast::error_code error;
            beast::get_lowest_layer(ws).socket().set_option(tcp::no_delay(true), error);

            auto self = shared_from_this();
            ws.async_accept(asio::bind_executor(strand, [self](beast::error_code acceptError) {
                if (acceptError) {
                    self->close();
                    return;
                }
                std::cout << "WebSocket client connected\n";
                asio::post(self->server.stateStrand, [self]() {
                    auto payload = std::make_shared<const std::string>(
                        self->server.controller.snapshotMessage());
                    self->send(std::move(payload));
                });
                self->doRead();
            }));
        }

        void doRead() {
            buffer.consume(buffer.size());
            auto self = shared_from_this();
            ws.async_read(buffer, asio::bind_executor(strand,
                [self](beast::error_code error, std::size_t) {
                    if (error) {
                        self->close();
                        return;
                    }

                    std::string message = beast::buffers_to_string(self->buffer.data());
                    asio::post(self->server.stateStrand,
                        [self, message = std::move(message)]() mutable {
                            if (self->closed) return;
                            SimulationController::Response response =
                                self->server.controller.handleMessage(message);
                            if (!response.toAll.empty()) {
                                self->server.broadcast(std::move(response.toAll));
                            }
                            if (!response.toSender.empty()) {
                                self->send(std::make_shared<const std::string>(
                                    std::move(response.toSender)));
                            }
                        });
                    self->doRead();
                }));
        }

        void enqueue(SharedMessage message) {
            if (closed) return;
            if (writeQueue.size() >= maxQueuedMessages) {
                close();
                return;
            }
            writeQueue.push_back(std::move(message));
            if (!writing) doWrite();
        }

        void doWrite() {
            if (writeQueue.empty()) {
                writing = false;
                return;
            }
            writing = true;
            ws.text(true);
            auto self = shared_from_this();
            ws.async_write(asio::buffer(*writeQueue.front()),
                asio::bind_executor(strand,
                    [self](beast::error_code error, std::size_t) {
                        if (error) {
                            self->close();
                            return;
                        }
                        self->writeQueue.pop_front();
                        self->doWrite();
                    }));
        }

        void close() {
            if (closed) return;
            closed = true;
            beast::error_code error;
            beast::get_lowest_layer(ws).socket().shutdown(tcp::socket::shutdown_both, error);
            beast::get_lowest_layer(ws).socket().close(error);
            server.removeSession(shared_from_this());
        }
    };

    WebSocketServer::WebSocketServer(std::uint16_t port, unsigned tickMs, const std::string& host)
        : stateStrand(asio::make_strand(ioContext)),
          acceptor(ioContext),
          tickTimer(ioContext),
          lastTick(std::chrono::steady_clock::now()),
          tickMs(tickMs == 0 ? 33 : tickMs) {
        const tcp::endpoint endpoint(asio::ip::make_address(host), port);
        acceptor.open(endpoint.protocol());
        acceptor.set_option(asio::socket_base::reuse_address(true));
        acceptor.bind(endpoint);
        acceptor.listen();
    }

    void WebSocketServer::run() {
        doAccept();
        lastTick = std::chrono::steady_clock::now();
        startTick();
        std::cout << "WebSocket server listening on port "
                  << acceptor.local_endpoint().port() << '\n';

        const unsigned hardware = std::thread::hardware_concurrency();
        const unsigned threadCount = std::max(1u, std::min(4u, hardware ? hardware : 1u));
        std::vector<std::thread> workers;
        workers.reserve(threadCount > 0 ? threadCount - 1 : 0);
        for (unsigned i = 1; i < threadCount; ++i) {
            workers.emplace_back([this]() { ioContext.run(); });
        }
        ioContext.run();
        for (auto& worker : workers) worker.join();
    }

    void WebSocketServer::doAccept() {
        acceptor.async_accept([this](beast::error_code error, tcp::socket socket) {
            if (!error) {
                auto session = std::make_shared<Session>(std::move(socket), *this);
                {
                    std::lock_guard<std::mutex> lock(sessionsMutex);
                    sessions.insert(session);
                }
                session->start();
            }
            doAccept();
        });
    }

    void WebSocketServer::startTick() {
        tickTimer.expires_after(std::chrono::milliseconds(tickMs));
        tickTimer.async_wait(asio::bind_executor(stateStrand,
            [this](beast::error_code error) {
                if (error) return;

                const auto now = std::chrono::steady_clock::now();
                const float dt = std::chrono::duration<float>(now - lastTick).count();
                lastTick = now;

                const std::string message = controller.tick(dt);
                if (!message.empty()) broadcast(message);
                startTick();
            }));
    }

    void WebSocketServer::broadcast(std::string message) {
        auto payload = std::make_shared<const std::string>(std::move(message));
        std::vector<std::shared_ptr<Session>> targets;
        {
            std::lock_guard<std::mutex> lock(sessionsMutex);
            targets.assign(sessions.begin(), sessions.end());
        }
        for (const auto& session : targets) {
            session->send(payload);
        }
    }

    void WebSocketServer::removeSession(const std::shared_ptr<Session>& session) {
        std::lock_guard<std::mutex> lock(sessionsMutex);
        sessions.erase(session);
    }
}
