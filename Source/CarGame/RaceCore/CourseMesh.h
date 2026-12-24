// Engine-independent geometry and scenery placement for the built-in course.
// Units: metres. Axes follow Unreal, and so does the triangle winding.
#pragma once

#include <array>
#include <vector>

namespace racecore
{
class TrackModel;

enum class Surface { Road, White, Red, Concrete, Pole, Ground, Sea, Foliage, FacadeA, FacadeB, Sky, Count };

struct MeshVertex
{
	float X, Y, Z;
	float Nx, Ny, Nz;
	float Tx, Ty, Tz; // direction of increasing U
	float U, V;
	float Rock, Sand; // Ground only: blend weights over grass
};

struct MeshPart
{
	std::vector<MeshVertex> Vertices;
	std::vector<int> Triangles;
};

struct RockPlacement
{
	double X, Y, Z, Yaw, Size; // Size is the longest side in metres
};

struct CourseMesh
{
	// Must match the sun in the sky picture; T_Sky is rotated to fit.
	static constexpr double SunAzimuthDeg = 230.0;
	static constexpr double SunElevationDeg = 48.0;
	static constexpr double SeaLevel = -2.0;
	static constexpr double SkyRadius = 7000.0;

	std::array<MeshPart, static_cast<int>(Surface::Count)> Parts;
	std::vector<RockPlacement> Rocks;

	const MeshPart& Part(Surface S) const { return Parts[static_cast<int>(S)]; }

	static CourseMesh Build(const TrackModel& Track);
};
}
