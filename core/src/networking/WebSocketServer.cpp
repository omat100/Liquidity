#include "WebSocketServer.hpp"

#include <chrono>
#include <deque>
#include <iostream>
#include <utility>

namespace networking {
    class WebSocketServer::Session : public std::enable_shared_from_this<WebSocketServer::Session> {
    public:
        Session(tcp::socket socket, WebSocketServer& server)
            : ws(std::move(socket)), server(server) {}

        void start() {
            ws.set_option(websocket::stream_base::timeout::suggested(beast::role_type::server));
            auto self = shared_from_this();
            ws.async_accept([self](beast::error_code error) {
                if (error) {
                    self->server.removeSession(self);
                    return;
                }
                std::cout << "WebSocket client connected\n";
                self->send(self->server.controller.snapshotMessage());
                self->doRead();
            });
        }

        void send(std::string message) {
            writeQueue.push_back(std::move(message));
            if (writing) return;
            doWrite();
        }

    private:
        websocket::stream<beast::tcp_stream> ws;
        beast::flat_buffer buffer;
        std::deque<std::string> writeQueue;
        bool writing = false;
        WebSocketServer& server;

        void doRead() {
            buffer.consume(buffer.size());
            auto self = shared_from_this();
            ws.async_read(buffer, [self](beast::error_code error, std::size_t) {
                if (error) {
                    self->server.removeSession(self);
                    return;
                }

                const std::string message = beast::buffers_to_string(self->buffer.data());
                SimulationController::Response response =
                    self->server.controller.handleMessage(message);
                if (!response.toAll.empty()) {
                    self->server.broadcast(response.toAll);
                }
                if (!response.toSender.empty()) {
                    self->send(response.toSender);
                }
                self->doRead();
            });
        }

        void doWrite() {
            if (writeQueue.empty()) {
                writing = false;
                return;
            }
            writing = true;
            ws.text(true);
            auto self = shared_from_this();
            ws.async_write(asio::buffer(writeQueue.front()),
                [self](beast::error_code error, std::size_t) {
                    if (error) {
                        self->server.removeSession(self);
                        return;
                    }
                    self->writeQueue.pop_front();
                    self->doWrite();
                });
        }
    };

    WebSocketServer::WebSocketServer(std::uint16_t port)
        : acceptor(ioContext), tickTimer(ioContext) {
        const tcp::endpoint endpoint(tcp::v4(), port);
        acceptor.open(endpoint.protocol());
        acceptor.set_option(asio::socket_base::reuse_address(true));
        acceptor.bind(endpoint);
        acceptor.listen();
    }

    void WebSocketServer::run() {
        doAccept();
        startTick();
        std::cout << "WebSocket server listening on port "
                  << acceptor.local_endpoint().port() << '\n';
        ioContext.run();
    }

    void WebSocketServer::doAccept() {
        acceptor.async_accept([this](beast::error_code error, tcp::socket socket) {
            if (!error) {
                auto session = std::make_shared<Session>(std::move(socket), *this);
                sessions.insert(session);
                session->start();
            }
            doAccept();
        });
    }

    void WebSocketServer::startTick() {
        tickTimer.expires_after(std::chrono::milliseconds(50));
        tickTimer.async_wait([this](beast::error_code error) {
            if (error) return;
            const std::string message = controller.tick(0.05f);
            if (!message.empty()) broadcast(message);
            startTick();
        });
    }

    void WebSocketServer::broadcast(const std::string& message) {
        for (const auto& session : sessions) {
            session->send(message);
        }
    }

    void WebSocketServer::removeSession(const std::shared_ptr<Session>& session) {
        sessions.erase(session);
    }
}
