// Engine-independent race course model. Units: metres, radians.
// Axes follow Unreal: X forward, Y right, Z up; positive yaw turns right.
#pragma once

#include <vector>

namespace racecore
{
constexpr double kPi = 3.14159265358979323846;

double Clamp(double V, double Lo, double Hi);
double Lerp(double A, double B, double T);
double SmoothStep(double Lo, double Hi, double V);
double WrapAngle(double A);

struct ControlPoint
{
	double X, Y, Z, HalfWidth;
};

struct TrackSample
{
	double X = 0, Y = 0, Z = 0;
	double Yaw = 0;
	double Curvature = 0; // signed, positive = right-hand bend
	double Slope = 0;     // dz/ds
	double HalfWidth = 8;
};

struct TrackPosition
{
	double S = 0;       // distance along the centre line
	double Lateral = 0; // positive = right of centre
	TrackSample Frame;  // interpolated centre-line frame at S
};

class TrackModel
{
public:
	// Closed loop through the points; the start line is at the first one.
	explicit TrackModel(const std::vector<ControlPoint>& Points, double Spacing = 4.0);

	// Built-in course, used until a map provides its own.
	static TrackModel MakeTestCourse();

	double Length() const { return TotalLength; }
	double Spacing() const { return Step; }
	const std::vector<TrackSample>& Samples() const { return Data; }

	double WrapS(double S) const;
	TrackSample At(double S) const;

	// Nearest position, searching only around HintS (cheap, for moving cars).
	TrackPosition Project(double X, double Y, double HintS) const;

	// Landscape for the test course; always stays below the road surface.
	double TerrainHeight(double X, double Y) const;

private:
	std::vector<TrackSample> Data;
	double TotalLength = 0;
	double Step = 4;
};
}
