// Drives a car the way the game intends: lift to slide into the tight corners,
// steer through them on the throttle, spend nitro on the straights.
#pragma once

#include "CarSim.h"

#include <cmath>

namespace racecore
{
inline CarInput DriveDemo(const TrackModel& Track, const CarState& Car)
{
	const TrackSample Aim = Track.At(Car.Track.S + 8 + Car.Speed * 0.35);
	const double Bend = std::fabs(Aim.Curvature);
	const double Need = Car.Speed * Car.Speed * Bend;
	CarInput In;
	In.Steer = Clamp(WrapAngle(std::atan2(Aim.Y - Car.Y, Aim.X - Car.X) - Car.Course) * 6.0, -1, 1);
	In.Throttle = 1;
	if (Car.DriftDir == 0 && Need > 18 && std::fabs(In.Steer) > 0.4) { In.Throttle = 0; }
	if (Need > 34) { In.Throttle = 0; In.Brake = 0.5; }
	In.bNitro = Bend < 0.002 && Car.DriftDir == 0 && !Car.bNitroHeld; // tap, do not hold
	return In;
}
}
