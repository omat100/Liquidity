#pragma once

#include <vector>
#include <cstddef>
#include "../math/Vector2.hpp"

namespace navigation {

    struct Node {
        size_t id;
        math::Vector2 position;
    };

    struct Edge {
        size_t from;
        size_t to;
        float distance;
    };

    // area nobody can walk through (a building or the line in front of it)
    struct Block {
        math::Vector2 min;
        math::Vector2 max;
        bool contains(const math::Vector2& p) const {
            return p.x > min.x && p.x < max.x && p.y > min.y && p.y < max.y;
        }
    };

    class Road {
    private:
        std::vector<Node> nodes;
        std::vector<Edge> edges;
        std::vector<Block> blocks;

    public:
        void addNode(math::Vector2 position);
        void addEdge(size_t from, size_t to);
        bool removeNode(size_t id);
        bool removeEdge(size_t from, size_t to);
        void clear();

        void addBlock(math::Vector2 min, math::Vector2 max);
        void connectBlocks();
        size_t connectPoint(math::Vector2 position);
        bool isBlocked(const math::Vector2& position) const;
        bool isBlocked(const math::Vector2& position, const math::Vector2& goal) const;
        bool isEntering(const math::Vector2& from, const math::Vector2& to, const math::Vector2& goal) const;
        bool isClear(const math::Vector2& from, const math::Vector2& to) const;
        math::Vector2 getNearestFree(const math::Vector2& position) const;

        const std::vector<Node>& getNodes() const;
        const std::vector<Edge>& getEdges() const;
    };
}
