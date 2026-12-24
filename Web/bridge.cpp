// Lets the browser page use the race code in Source/CarGame/RaceCore.
#include "CourseMesh.h"
#include "DemoDriver.h"
#include "RaceSim.h"
#include "TrackModel.h"

#include <cstdint>
#include <vector>

#define EXPORT(Name) extern "C" __attribute__((export_name(#Name)))

using namespace racecore;

namespace
{
constexpr int NumLaps = 3;
const TrackModel* Track = nullptr;
RaceSim* Sim = nullptr;
CourseMesh* Course = nullptr;
std::vector<float> Numbers; // whatever was asked for last

const float* Send() { return Numbers.data(); }
void Put(double V) { Numbers.push_back(static_cast<float>(V)); }
}

EXPORT(init) void Init()
{
	Track = new TrackModel(TrackModel::MakeTestCourse());
	Sim = new RaceSim(*Track, nullptr, NumLaps);
	Course = new CourseMesh(CourseMesh::Build(*Track));
}

// The scenery. Each vertex is 13 floats, see MeshVertex.
EXPORT(vertices) const MeshVertex* Vertices(int Part) { return Course->Parts[Part].Vertices.data(); }
EXPORT(vertex_count) int VertexCount(int Part) { return static_cast<int>(Course->Parts[Part].Vertices.size()); }
EXPORT(indices) const int* Indices(int Part) { return Course->Parts[Part].Triangles.data(); }
EXPORT(index_count) int IndexCount(int Part) { return static_cast<int>(Course->Parts[Part].Triangles.size()); }
EXPORT(rock_count) int RockCount() { return static_cast<int>(Course->Rocks.size()); }
EXPORT(rocks) const float* Rocks()
{
	Numbers.clear();
	for (const RockPlacement& R : Course->Rocks) { for (const double V : { R.X, R.Y, R.Z, R.Yaw, R.Size }) { Put(V); } }
	return Send();
}
EXPORT(free_scenery) void FreeScenery() { delete Course; Course = nullptr; }

// Centre line for the map: x, y pairs.
EXPORT(line_count) int LineCount() { return static_cast<int>(Track->Samples().size()); }
EXPORT(line) const float* Line()
{
	Numbers.clear();
	for (const TrackSample& P : Track->Samples()) { Put(P.X); Put(P.Y); }
	return Send();
}

EXPORT(start) void Start() { Sim->StartRace(); }
EXPORT(advance) void Advance(double Dt, double Throttle, double Brake, double Steer, int bNitro)
{
	CarInput In;
	In.Throttle = Throttle;
	In.Brake = Brake;
	In.Steer = Steer;
	In.bNitro = bNitro != 0;
	Sim->Advance(Dt, In);
}
// For checks: the driver of the trailer takes the wheel.
EXPORT(advance_demo) void AdvanceDemo(double Dt) { Sim->Advance(Dt, DriveDemo(*Track, Sim->Player().Car)); }

EXPORT(racer_count) int RacerCount() { return RaceSim::NumRacers; }
// 13 floats for each car, the player last.
EXPORT(cars) const float* Cars()
{
	Numbers.clear();
	for (const Racer& R : Sim->Racers())
	{
		const CarState& C = R.Car;
		for (const double V : { C.X, C.Y, C.Z, C.Nx, C.Ny, C.Nz, C.Yaw, C.Course, C.Speed, C.Steer, static_cast<double>(C.DriftDir), C.Slip(), C.NitroTime }) { Put(V); }
	}
	return Send();
}
// The race as the player sees it. The order is repeated in core.js.
EXPORT(race) const float* Race()
{
	constexpr int Me = RaceSim::PlayerIndex;
	const Racer& R = Sim->Player();
	Numbers.clear();
	for (const double V : { static_cast<double>(static_cast<int>(Sim->Phase())), Sim->Countdown(), Sim->RaceTime(),
		static_cast<double>(Sim->RankOf(Me)), static_cast<double>(Sim->CurrentLap(Me)), static_cast<double>(Sim->NumLaps()),
		R.LapStart, R.BestLap, R.FinishTime, R.bSlipstream ? 1.0 : 0.0, Sim->IsWrongWay(Me) ? 1.0 : 0.0,
		R.Car.NitroGauge, static_cast<double>(R.Car.Gear), R.Car.Rpm, R.Car.bAirborne ? 1.0 : 0.0, R.Distance }) { Put(V); }
	return Send();
}
// Where a camera Behind metres back along Yaw may stand without leaving the course.
EXPORT(camera_spot) const float* CameraSpot(double Yaw, double Behind)
{
	const CarState& Car = Sim->Player().Car;
	const TrackPosition At = Track->Project(Car.X - std::cos(Yaw) * Behind, Car.Y - std::sin(Yaw) * Behind, Car.Track.S - Behind);
	const double Limit = At.Frame.HalfWidth - 0.4;
	const double Lateral = Clamp(At.Lateral, -Limit, Limit);
	Numbers.clear();
	Put(At.Frame.X - std::sin(At.Frame.Yaw) * Lateral);
	Put(At.Frame.Y + std::cos(At.Frame.Yaw) * Lateral);
	return Send();
}
