#include "CarSim.h"

#include <algorithm>
#include <cmath>

namespace racecore
{
static const double GearTop[6] = {18, 31, 43, 54, 64, 84};
static const double Gravity = 9.8;

GroundHit SampleGround(const IGround* Ground, const CarState& Car)
{
	GroundHit Hit;
	if (Ground && Ground->Sample(Car.X, Car.Y, Car.Z, Hit)) { return Hit; }
	const TrackSample& F = Car.Track.Frame;
	const double Size = std::sqrt(1.0 + F.Slope * F.Slope);
	Hit.Z = F.Z;
	Hit.Nx = -F.Slope * std::cos(F.Yaw) / Size;
	Hit.Ny = -F.Slope * std::sin(F.Yaw) / Size;
	Hit.Nz = 1.0 / Size;
	return Hit;
}

void PlaceCar(const TrackModel& Track, const IGround* Ground, double S, double Lateral, CarState& Car)
{
	Car = CarState();
	const TrackSample F = Track.At(S);
	Car.X = F.X - std::sin(F.Yaw) * Lateral;
	Car.Y = F.Y + std::cos(F.Yaw) * Lateral;
	Car.Z = F.Z;
	Car.Yaw = Car.Course = F.Yaw;
	Car.Track = Track.Project(Car.X, Car.Y, S);
	const GroundHit Hit = SampleGround(Ground, Car);
	Car.Z = Hit.Z;
	Car.Nx = Hit.Nx; Car.Ny = Hit.Ny; Car.Nz = Hit.Nz;
}

static void UpdateGear(CarState& Car)
{
	if (Car.Gear < 6 && Car.Speed > GearTop[Car.Gear - 1] * 0.97) { ++Car.Gear; }
	if (Car.Gear > 1 && Car.Speed < GearTop[Car.Gear - 2] * 0.80) { --Car.Gear; }
	Car.Rpm = Clamp(0.15 + 0.85 * Car.Speed / GearTop[Car.Gear - 1], 0.15, 1.0);
}

static void ResolveWall(CarState& Car, const CarSpec& Spec, double Dt)
{
	const TrackSample& F = Car.Track.Frame;
	const double Limit = F.HalfWidth - Spec.HalfWidth;
	if (std::fabs(Car.Track.Lateral) <= Limit) { return; }

	const double Side = Car.Track.Lateral > 0 ? 1.0 : -1.0;
	const double Push = Side * Limit - Car.Track.Lateral;
	Car.X -= std::sin(F.Yaw) * Push;
	Car.Y += std::cos(F.Yaw) * Push;
	Car.Track.Lateral = Side * Limit;

	const double Rel = WrapAngle(Car.Course - F.Yaw);
	double Along = Car.Speed * std::cos(Rel);
	double Across = Car.Speed * std::sin(Rel);
	if (Across * Side > 0)
	{
		if (std::fabs(Across) > 2.0) { Car.WallTimer = 0.25; }
		Along *= 1.0 - 0.35 * std::fabs(std::sin(Rel));
		Across *= -0.2;
		Car.Speed = std::hypot(Along, Across);
		Car.Course = WrapAngle(F.Yaw + std::atan2(Across, Along));
		Car.DriftDir = 0;
	}
	// Turn the nose back along the course so nobody gets stuck on a wall.
	Car.Yaw = WrapAngle(Car.Yaw + Clamp(WrapAngle(F.Yaw - Car.Yaw), -2.5 * Dt, 2.5 * Dt));
}

static void StepHeight(const IGround* Ground, CarState& Car, double Dt)
{
	// Follow the road, or fly when it drops away faster than gravity.
	const GroundHit Hit = SampleGround(Ground, Car);
	const double Ballistic = Car.Z + Car.VelZ * Dt - 0.5 * Gravity * Dt * Dt;
	if (Ballistic > Hit.Z + 1e-4)
	{
		Car.Z = Ballistic;
		Car.VelZ -= Gravity * Dt;
	}
	else
	{
		// Vertical speed comes from the surface slope, smoothed over mesh facets.
		const double Climb = -(Hit.Nx * std::cos(Car.Course) + Hit.Ny * std::sin(Car.Course)) / std::max(Hit.Nz, 0.3);
		const double Wanted = Clamp(Car.Speed * Climb, -12.0, 12.0);
		Car.VelZ += (Wanted - Car.VelZ) * (1.0 - std::exp(-25.0 * Dt));
		Car.Z = Hit.Z;
	}
	// Small gaps are suspension travel, not flight: keep control until 15 cm.
	Car.bAirborne = Car.Z - Hit.Z > 0.15;

	const double Blend = 1.0 - std::exp(-(Car.bAirborne ? 2.0 : 12.0) * Dt);
	Car.Nx += (Hit.Nx - Car.Nx) * Blend;
	Car.Ny += (Hit.Ny - Car.Ny) * Blend;
	Car.Nz += (Hit.Nz - Car.Nz) * Blend;
}

void StepCar(const TrackModel& Track, const IGround* Ground, const CarSpec& Spec, const CarInput& Input,
	double TopScale, double ExtraAccel, CarState& Car, double Dt)
{
	const double Throttle = Clamp(Input.Throttle, 0.0, 1.0);
	const double Brake = Clamp(Input.Brake, 0.0, 1.0);
	Car.Steer += (Clamp(Input.Steer, -1.0, 1.0) - Car.Steer) * (1.0 - std::exp(-9.0 * Dt));

	// Nitro: one press burns one full tank.
	if (Input.bNitro && !Car.bNitroHeld && Car.NitroTime <= 0 && Car.NitroGauge >= 1.0)
	{
		Car.NitroGauge -= 1.0;
		Car.NitroTime = Spec.NitroSeconds;
	}
	Car.bNitroHeld = Input.bNitro;
	const bool bBoost = Car.NitroTime > 0;
	Car.NitroTime = std::max(0.0, Car.NitroTime - Dt);
	Car.WallTimer = std::max(0.0, Car.WallTimer - Dt);

	if (!Car.bAirborne)
	{
		const double Top = Spec.TopSpeed * TopScale * (bBoost ? Spec.NitroTopScale : 1.0);
		const double Ratio = Car.Speed / Top;
		const double Power = Spec.Accel + ExtraAccel + (bBoost ? Spec.NitroAccel : 0.0);
		double Accel = (bBoost ? 1.0 : Throttle) * Power * (1.0 - Ratio * Ratio);
		if (Ratio > 1.0) { Accel = -60.0 * (Ratio - 1.0); }
		Accel -= (1.0 - Throttle) * 3.0;
		Accel -= Brake * Spec.Brake * (Car.DriftDir != 0 ? 0.35 : 1.0);
		Accel += Gravity * 0.5 * (Car.Nx * std::cos(Car.Course) + Car.Ny * std::sin(Car.Course));

		// Lift off (or tap the brake) while steering to start a drift.
		const bool bTrigger = Throttle < 0.2 || Brake > 0.2;
		if (Car.DriftDir == 0 && bTrigger && Car.Speed > Spec.MinDriftSpeed && std::fabs(Car.Steer) > 0.35)
		{
			Car.DriftDir = Car.Steer > 0 ? 1 : -1;
		}

		const double SafeSpeed = std::max(Car.Speed, 1.0);
		if (Car.DriftDir != 0)
		{
			const double Dir = Car.DriftDir;
			const double Into = Car.Steer * Dir; // > 0: steering into the slide
			double Slide = Car.Slip();
			const double Target = Into > 0.1 ? Dir * Spec.MaxDriftAngle * (0.4 + 0.6 * Into) : 0.0;
			const double Rate = Into < -0.2 ? 5.0 : (Into > 0.1 ? 3.5 : 1.8);
			Slide += (Target - Slide) * (1.0 - std::exp(-Rate * Dt));
			const double Amount = Clamp(Slide * Dir / Spec.MaxDriftAngle, 0.0, 1.0);
			const double Pull = Spec.DriftLateral * Amount + Spec.GripLateral * std::max(0.0, Into) * (1.0 - Amount);
			Car.Course = WrapAngle(Car.Course + Dir * std::min(Pull / SafeSpeed, 1.4) * Dt);
			Car.Yaw = WrapAngle(Car.Course + Slide);
			Accel -= Spec.DriftDrag * Amount;
			Car.NitroGauge = std::min(3.0, Car.NitroGauge + Amount * Car.Speed * Spec.NitroChargeRate * Dt);
			if ((Amount < 0.12 && Into < 0.1) || Car.Speed < Spec.MinDriftSpeed * 0.7) { Car.DriftDir = 0; }
		}
		else
		{
			const double YawRate = std::min(1.2 * std::min(1.0, Car.Speed / 10.0), Spec.GripLateral / SafeSpeed);
			Car.Yaw = WrapAngle(Car.Yaw + Car.Steer * YawRate * Dt);
			Car.Course = WrapAngle(Car.Course + Car.Slip() * (1.0 - std::exp(-10.0 * Dt)));
		}
		Car.Speed = std::max(0.0, Car.Speed + Accel * Dt);
	}

	Car.X += std::cos(Car.Course) * Car.Speed * Dt;
	Car.Y += std::sin(Car.Course) * Car.Speed * Dt;
	Car.Track = Track.Project(Car.X, Car.Y, Car.Track.S);
	ResolveWall(Car, Spec, Dt);
	StepHeight(Ground, Car, Dt);
	UpdateGear(Car);
}
}
