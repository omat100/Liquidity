#pragma once

namespace navigation {
    // who may walk on a piece of ground
    enum class RestrictedZone {
        Free,      // everyone, also used for ordinary obstacles that are simply in the way
        StaffOnly, // staff, visitors walk around it
        NoEntry    // nobody
    };
}
