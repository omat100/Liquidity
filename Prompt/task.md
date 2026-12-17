# SIMULATION GAME INTERFACE
## CONTEXT
WE R MAKING A SIMULATION GAME WHEREIN WE NEED TO SIMULATE A WINTER FAIR. THE USER WILL BE A CROWD EVENT MANAGER WHO WANTS TO TEST AND SIMULATE VARIOUS LAYOUTS AND EXPERIMENT WITH HOW THE THINGS WILL GO WITH DIFFERENT LAYOUTS

## CONSTRAINTS
1. U R NOT ALLOWED TO CHANGE ANY BACKEND FILES
2. 









1. keep some example layouts (the example layout should show their dimension) (the layout should show up rectangular and square layout)
2. Add an option of custom layout.
3. for custom layout, the person should first give the dimension or select from default (the dimensions should be in meters or foots)
4. there should be drag and drop option for the selecting the type of stall it want to place. below is the object we have defined:
namespace object {
    enum class Size {
        small,
        medium,
        large,
        ultraLarge
    };
}
namespace object {
    enum class BuildingType {
        Stall,
        HeaterTent,
        Stage,
        Barricade,
        SittingArea
    };
}  

Note: ultra large is mainly used for sitting area. if the user uses ultra large other than sitting area he should be getting a warning. give default measurements to the types in the size and should be editable (if the it is edited then the effect should be shown on the already placed objects and upcoming objects too)

5. there should be 2 modes edit layout mode and simulate mode. in simulate mode user can simulate and edit layout mode user can edit layout only. in simulate mode the user has option of changing the layout (layout names should be shown as dropdown).
6. there should be "path" and "open area" as two data types for setting moveable space. these will be set as hold and drag elements. after the layout is switched out of the simulation mode then fill the empty/unassigned area as "open area" .