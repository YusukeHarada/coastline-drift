// Arcade car handling: grip driving plus a stylised, speed-preserving drift.
#pragma once

#include "TrackModel.h"

namespace racecore
{
// All handling values to tune live here.
struct CarSpec
{
	double TopSpeed = 69.5;     // m/s (about 250 km/h)
	double Accel = 14.0;
	double Brake = 28.0;
	double GripLateral = 20.0;  // cornering acceleration while gripping
	double DriftLateral = 36.0; // cornering acceleration at full drift angle
	double MaxDriftAngle = 0.62;
	double DriftDrag = 5.0;
	double MinDriftSpeed = 25.0;
	double NitroChargeRate = 0.0075;
	double NitroSeconds = 2.5;
	double NitroTopScale = 1.2;
	double NitroAccel = 14.0;
	double HalfWidth = 0.95;
};

struct CarInput
{
	double Throttle = 0; // 0..1
	double Brake = 0;    // 0..1
	double Steer = 0;    // -1 left .. +1 right
	bool bNitro = false;
};

struct GroundHit
{
	double Z = 0;
	double Nx = 0, Ny = 0, Nz = 1;
};

// Road surface lookup. Unreal implements it with line traces; without one the
// height of the centre line is used.
class IGround
{
public:
	virtual ~IGround() = default;
	virtual bool Sample(double X, double Y, double NearZ, GroundHit& Out) const = 0;
};

struct CarState
{
	double X = 0, Y = 0, Z = 0, VelZ = 0;
	double Nx = 0, Ny = 0, Nz = 1; // smoothed road normal
	double Yaw = 0;    // where the nose points
	double Course = 0; // where the car travels
	double Speed = 0;
	double Steer = 0;  // smoothed steering
	int DriftDir = 0;  // -1 / 0 / +1
	bool bAirborne = false;
	double NitroGauge = 0; // 0..3 tanks
	double NitroTime = 0;
	double WallTimer = 0;  // > 0 shortly after hitting a wall
	bool bNitroHeld = false;
	int Gear = 1;
	double Rpm = 0;        // 0..1
	TrackPosition Track;

	double Slip() const { return WrapAngle(Yaw - Course); }
};

GroundHit SampleGround(const IGround* Ground, const CarState& Car);
void PlaceCar(const TrackModel& Track, const IGround* Ground, double S, double Lateral, CarState& Car);
// TopScale / ExtraAccel carry slipstream and AI balancing.
void StepCar(const TrackModel& Track, const IGround* Ground, const CarSpec& Spec, const CarInput& Input,
	double TopScale, double ExtraAccel, CarState& Car, double Dt);
}
