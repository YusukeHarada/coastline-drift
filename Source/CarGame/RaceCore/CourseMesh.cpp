#include "CourseMesh.h"

#include "TrackModel.h"

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace racecore
{
namespace
{
struct V3 { double X, Y, Z; };
V3 operator+(const V3& A, const V3& B) { return { A.X + B.X, A.Y + B.Y, A.Z + B.Z }; }
V3 operator-(const V3& A, const V3& B) { return { A.X - B.X, A.Y - B.Y, A.Z - B.Z }; }
V3 operator*(const V3& A, double S) { return { A.X * S, A.Y * S, A.Z * S }; }
double Dot(const V3& A, const V3& B) { return A.X * B.X + A.Y * B.Y + A.Z * B.Z; }
V3 Cross(const V3& A, const V3& B) { return { A.Y * B.Z - A.Z * B.Y, A.Z * B.X - A.X * B.Z, A.X * B.Y - A.Y * B.X }; }
V3 Unit(const V3& A) { const double L = std::sqrt(Dot(A, A)); return L > 1e-9 ? A * (1.0 / L) : V3{ 0, 0, 1 }; }
const V3 Up{ 0, 0, 1 };

struct Uv { double U, V; };

MeshVertex MakeVertex(const V3& P, const V3& N, const V3& T, const Uv& Tex, double Rock = 0, double Sand = 0)
{
	auto F = [](double D) { return static_cast<float>(D); };
	return { F(P.X), F(P.Y), F(P.Z), F(N.X), F(N.Y), F(N.Z), F(T.X), F(T.Y), F(T.Z), F(Tex.U), F(Tex.V), F(Rock), F(Sand) };
}

// Corners go around the quad; Facing picks which side is visible.
void AddQuad(MeshPart& Out, const std::array<V3, 4>& P, const std::array<Uv, 4>& T, const V3& Facing, const V3* Shading = nullptr)
{
	V3 Normal = Unit(Cross(P[2] - P[0], P[3] - P[1]));
	const bool bFlip = Dot(Normal, Facing) < 0;
	if (bFlip) { Normal = Normal * -1.0; }
	// Direction of increasing U, from the edges at the first corner.
	const V3 E1 = P[1] - P[0], E2 = P[3] - P[0];
	const double Du1 = T[1].U - T[0].U, Dv1 = T[1].V - T[0].V, Du2 = T[3].U - T[0].U, Dv2 = T[3].V - T[0].V;
	const double Det = Du1 * Dv2 - Du2 * Dv1;
	const V3 Tangent = std::abs(Det) > 1e-12 ? Unit((E1 * Dv2 - E2 * Dv1) * (1.0 / Det)) : Unit(E1);
	const int First = static_cast<int>(Out.Vertices.size());
	for (int I = 0; I < 4; ++I) { Out.Vertices.push_back(MakeVertex(P[I], Shading ? *Shading : Normal, Tangent, T[I])); }
	// Unreal's front faces wind against the right-handed cross product.
	const int Same[6] = { 0, 2, 1, 0, 3, 2 }, Flipped[6] = { 0, 1, 2, 0, 2, 3 };
	for (const int I : bFlip ? Flipped : Same) { Out.Triangles.push_back(First + I); }
}

// A box standing on Base. The top can go to another part (roofs).
void AddBox(MeshPart& Sides, MeshPart& Top, const V3& Base, double Yaw, const V3& Size, double TexelMetres)
{
	const V3 F{ std::cos(Yaw) * Size.X * 0.5, std::sin(Yaw) * Size.X * 0.5, 0 };
	const V3 R{ -std::sin(Yaw) * Size.Y * 0.5, std::cos(Yaw) * Size.Y * 0.5, 0 };
	const V3 H{ 0, 0, Size.Z };
	const V3 P[4] = { Base + F + R, Base + F - R, Base - F - R, Base - F + R };
	const double A = Size.X / TexelMetres, B = Size.Y / TexelMetres, C = Size.Z / TexelMetres;
	AddQuad(Top, { P[0] + H, P[1] + H, P[2] + H, P[3] + H }, { Uv{ 0, 0 }, Uv{ B, 0 }, Uv{ B, A }, Uv{ 0, A } }, Up);
	for (int I = 0; I < 4; ++I)
	{
		const V3& Q0 = P[I];
		const V3& Q1 = P[(I + 1) % 4];
		const double W = I % 2 == 0 ? B : A;
		AddQuad(Sides, { Q0, Q1, Q1 + H, Q0 + H }, { Uv{ 0, 0 }, Uv{ W, 0 }, Uv{ W, -C }, Uv{ 0, -C } }, (Q0 + Q1) * 0.5 - Base);
	}
}

// Repeatable random numbers, so the scenery is the same on every run.
struct Random
{
	std::uint32_t State = 20260;
	double Next()
	{
		State ^= State << 13; State ^= State >> 17; State ^= State << 5;
		return State / 4294967296.0;
	}
	double Range(double Lo, double Hi) { return Lo + (Hi - Lo) * Next(); }
};

V3 FramePoint(const TrackSample& S, double Lateral, double Height)
{
	return { S.X - std::sin(S.Yaw) * Lateral, S.Y + std::cos(S.Yaw) * Lateral, S.Z + Height };
}

// Distance from the nearest road edge.
double RoadClearance(const TrackModel& Track, double X, double Y)
{
	double Best = 1e30;
	for (const TrackSample& P : Track.Samples())
	{
		Best = std::min(Best, std::hypot(P.X - X, P.Y - Y) - P.HalfWidth);
	}
	return Best;
}

void AddTree(MeshPart& Out, const V3& Base, double Yaw, double Height, int Kind)
{
	// The picture holds four trees in a 2 x 2 grid, each standing at its bottom edge.
	const double U0 = (Kind % 2) * 0.5 + 0.004, V0 = (Kind / 2) * 0.5 + 0.004, U1 = U0 + 0.492, V1 = V0 + 0.492;
	for (int I = 0; I < 2; ++I)
	{
		const double A = Yaw + I * kPi * 0.5;
		const V3 Half{ std::cos(A) * Height * 0.5, std::sin(A) * Height * 0.5, 0 };
		const V3 H{ 0, 0, Height };
		const V3 Side{ -std::sin(A), std::cos(A), 0 };
		// Both sides are real faces: soft, upward lighting works on each of them.
		for (const double Sign : { 1.0, -1.0 })
		{
			const V3 Facing = Side * Sign;
			const V3 Soft = Unit(Up + Facing * 0.45);
			AddQuad(Out, { Base - Half, Base + Half, Base + Half + H, Base - Half + H },
				{ Uv{ U0, V1 }, Uv{ U1, V1 }, Uv{ U1, V0 }, Uv{ U0, V0 } }, Facing, &Soft);
		}
	}
}
}

CourseMesh CourseMesh::Build(const TrackModel& Track)
{
	CourseMesh Out;
	auto Get = [&Out](Surface S) -> MeshPart& { return Out.Parts[static_cast<int>(S)]; };
	MeshPart& Road = Get(Surface::Road);
	MeshPart& White = Get(Surface::White);
	MeshPart& Red = Get(Surface::Red);
	MeshPart& Concrete = Get(Surface::Concrete);
	MeshPart& Pole = Get(Surface::Pole);
	MeshPart& Ground = Get(Surface::Ground);
	constexpr double GroundTile = 7.0;

	const std::vector<TrackSample>& Samples = Track.Samples();
	const int Count = static_cast<int>(Samples.size());
	for (int I = 0; I < Count; ++I)
	{
		const TrackSample& A = Samples[I];
		const TrackSample& B = Samples[(I + 1) % Count];
		const double S0 = I * Track.Spacing(), S1 = S0 + Track.Spacing();
		// A ribbon between two lateral / height profiles along this segment.
		auto Ribbon = [&](MeshPart& Part, double LatA0, double LatB0, double H0, double LatA1, double LatB1, double H1, const V3& Facing, double Tile)
		{
			const double W = std::hypot(LatA1 - LatA0, H1 - H0) / Tile;
			AddQuad(Part, { FramePoint(A, LatA0, H0), FramePoint(B, LatB0, H0), FramePoint(B, LatB1, H1), FramePoint(A, LatA1, H1) },
				{ Uv{ 0, S0 / Tile }, Uv{ 0, S1 / Tile }, Uv{ W, S1 / Tile }, Uv{ W, S0 / Tile } }, Facing);
		};
		const double Wa = A.HalfWidth, Wb = B.HalfWidth;
		Ribbon(Road, -Wa - 0.5, -Wb - 0.5, 0.0, Wa + 0.5, Wb + 0.5, 0.0, Up, 5.0);
		if (I % 4 < 2) { Ribbon(White, -0.1, -0.1, 0.03, 0.1, 0.1, 0.03, Up, 4.0); }

		const V3 Right{ -std::sin(A.Yaw), std::cos(A.Yaw), 0 };
		const bool bCorner = std::abs(A.Curvature) > 1.0 / 220.0;
		for (const double Side : { -1.0, 1.0 })
		{
			const double Sa = Side * Wa, Sb = Side * Wb;
			Ribbon(White, Sa - Side * 0.6, Sb - Side * 0.6, 0.03, Sa - Side * 0.4, Sb - Side * 0.4, 0.03, Up, 4.0);
			// Red and white barriers mark the corners.
			MeshPart& Barrier = bCorner ? ((I / 2) % 2 == 0 ? Red : White) : Concrete;
			Ribbon(Barrier, Sa, Sb, 0.0, Sa, Sb, 0.9, Right * -Side, 4.0);
			Ribbon(Barrier, Sa, Sb, 0.9, Sa + Side * 0.4, Sb + Side * 0.4, 0.9, Up, 4.0);
			Ribbon(Barrier, Sa + Side * 0.4, Sb + Side * 0.4, 0.9, Sa + Side * 0.4, Sb + Side * 0.4, -0.5, Right * Side, 4.0);
			// The verge shares the ground texture, mapped from above.
			const std::array<V3, 4> Bank = { FramePoint(A, Sa + Side * 0.4, 0.0), FramePoint(B, Sb + Side * 0.4, 0.0),
				FramePoint(B, Sb + Side * 12.0, -6.0), FramePoint(A, Sa + Side * 12.0, -6.0) };
			std::array<Uv, 4> BankUv;
			for (int K = 0; K < 4; ++K) { BankUv[K] = { Bank[K].X / GroundTile, Bank[K].Y / GroundTile }; }
			AddQuad(Ground, Bank, BankUv, Up);
			if (I % 10 == 0) // regular posts give a sense of speed
			{
				AddBox(Pole, Pole, FramePoint(A, Sa + Side * 1.2, -1.0), A.Yaw, { 0.2, 0.2, 7.5 }, 2.0);
				AddBox(White, White, FramePoint(A, Sa + Side * 0.2, 6.4), A.Yaw, { 0.3, 2.2, 0.15 }, 2.0);
			}
		}
	}

	// Start line and gantry.
	const TrackSample Start = Track.At(0.0);
	const TrackSample StartEnd = Track.At(1.2);
	constexpr int Squares = 18;
	for (int I = 0; I < Squares; I += 2)
	{
		const double L0 = Start.HalfWidth * (2.0 * I / Squares - 1.0);
		const double L1 = Start.HalfWidth * (2.0 * (I + 1) / Squares - 1.0);
		AddQuad(White, { FramePoint(Start, L0, 0.04), FramePoint(StartEnd, L0, 0.04), FramePoint(StartEnd, L1, 0.04), FramePoint(Start, L1, 0.04) },
			{ Uv{ 0, 0 }, Uv{ 0, 0.3 }, Uv{ 0.3, 0.3 }, Uv{ 0.3, 0 } }, Up);
	}
	for (const double Side : { -1.0, 1.0 })
	{
		AddBox(Pole, Pole, FramePoint(Start, Side * (Start.HalfWidth + 0.8), 0.0), Start.Yaw, { 0.6, 0.6, 7.0 }, 2.0);
	}
	AddBox(Red, Red, FramePoint(Start, 0.0, 6.0), Start.Yaw, { 0.8, (Start.HalfWidth + 1.0) * 2.0, 1.4 }, 4.0);

	// Landscape grid around the course, smoothly shaded.
	double MinX = 1e30, MinY = 1e30, MaxX = -1e30, MaxY = -1e30;
	for (const TrackSample& P : Samples)
	{
		MinX = std::min(MinX, P.X); MaxX = std::max(MaxX, P.X);
		MinY = std::min(MinY, P.Y); MaxY = std::max(MaxY, P.Y);
	}
	constexpr double Cell = 20.0, Margin = 320.0;
	const int X0 = static_cast<int>(std::floor((MinX - Margin) / Cell)), X1 = static_cast<int>(std::ceil((MaxX + Margin) / Cell));
	const int Y0 = static_cast<int>(std::floor((MinY - Margin) / Cell)), Y1 = static_cast<int>(std::ceil((MaxY + Margin) / Cell));
	const int Stride = X1 - X0 + 1, Rows = Y1 - Y0 + 1;
	std::vector<double> Heights;
	Heights.reserve(static_cast<std::size_t>(Stride) * Rows);
	for (int Y = Y0; Y <= Y1; ++Y)
	{
		for (int X = X0; X <= X1; ++X) { Heights.push_back(Track.TerrainHeight(X * Cell, Y * Cell)); }
	}
	const int GridFirst = static_cast<int>(Ground.Vertices.size());
	for (int Y = 0; Y < Rows; ++Y)
	{
		for (int X = 0; X < Stride; ++X)
		{
			auto H = [&](int Gx, int Gy) { return Heights[std::clamp(Gy, 0, Rows - 1) * Stride + std::clamp(Gx, 0, Stride - 1)]; };
			const double Dx = (H(X + 1, Y) - H(X - 1, Y)) / (2 * Cell), Dy = (H(X, Y + 1) - H(X, Y - 1)) / (2 * Cell);
			const V3 P{ (X + X0) * Cell, (Y + Y0) * Cell, H(X, Y) };
			const double Slope = std::hypot(Dx, Dy);
			const double Sand = 1.0 - SmoothStep(SeaLevel + 1.5, SeaLevel + 5.0, P.Z);
			Ground.Vertices.push_back(MakeVertex(P, Unit({ -Dx, -Dy, 1 }), Unit({ 1, 0, Dx }),
				{ P.X / GroundTile, P.Y / GroundTile }, SmoothStep(0.24, 0.45, Slope) * (1.0 - Sand), Sand));
		}
	}
	for (int Y = 0; Y + 1 < Rows; ++Y)
	{
		for (int X = 0; X + 1 < Stride; ++X)
		{
			const int K = GridFirst + Y * Stride + X;
			for (const int V : { K, K + Stride + 1, K + 1, K, K + Stride, K + Stride + 1 }) { Ground.Triangles.push_back(V); }
		}
	}
	constexpr double Far = 6500.0, SeaTile = 24.0;
	// Split up, because huge triangles lose texture precision.
	constexpr int SeaCells = 10;
	for (int Y = 0; Y < SeaCells; ++Y)
	{
		for (int X = 0; X < SeaCells; ++X)
		{
			const double A0 = Far * (2.0 * X / SeaCells - 1), A1 = Far * (2.0 * (X + 1) / SeaCells - 1);
			const double B0 = Far * (2.0 * Y / SeaCells - 1), B1 = Far * (2.0 * (Y + 1) / SeaCells - 1);
			AddQuad(Get(Surface::Sea), { V3{ A0, B0, SeaLevel }, V3{ A1, B0, SeaLevel }, V3{ A1, B1, SeaLevel }, V3{ A0, B1, SeaLevel } },
				{ Uv{ A0 / SeaTile, B0 / SeaTile }, Uv{ A1 / SeaTile, B0 / SeaTile }, Uv{ A1 / SeaTile, B1 / SeaTile }, Uv{ A0 / SeaTile, B1 / SeaTile } }, Up);
		}
	}

	// Buildings on the land side.
	Random Rng;
	struct Footprint { double X, Y, Radius; };
	std::vector<Footprint> Used;
	auto IsFree = [&Used](double X, double Y, double Radius)
	{
		return std::none_of(Used.begin(), Used.end(), [&](const Footprint& F) { return std::hypot(F.X - X, F.Y - Y) < F.Radius + Radius; });
	};
	for (int I = 8; I < Count && Used.size() < 18; I += 9)
	{
		const double Side = Rng.Next() < 0.5 ? -1.0 : 1.0;
		const V3 Size{ Rng.Range(14, 26), Rng.Range(12, 18), 3.5 * std::floor(Rng.Range(4, 13)) };
		const double Radius = std::hypot(Size.X, Size.Y) * 0.5;
		const V3 P = FramePoint(Samples[I], Side * (Samples[I].HalfWidth + Radius + Rng.Range(16, 40)), 0);
		const double Z = Track.TerrainHeight(P.X, P.Y);
		if (Z < 1.5 || RoadClearance(Track, P.X, P.Y) < Radius + 13.0 || !IsFree(P.X, P.Y, Radius + 6.0)) { continue; }
		const bool bA = Used.size() % 2 == 0;
		AddBox(Get(bA ? Surface::FacadeA : Surface::FacadeB), Concrete, { P.X, P.Y, Z - 5.0 }, Samples[I].Yaw, { Size.X, Size.Y, Size.Z + 5.0 }, 14.0);
		AddBox(Concrete, Concrete, { P.X, P.Y, Z + Size.Z }, Samples[I].Yaw, { Size.X * 0.4, Size.Y * 0.4, 2.8 }, 4.0);
		Used.push_back({ P.X, P.Y, Radius });
	}

	// Trees and rocks along both sides, thinning out with distance.
	for (int I = 0; I < Count; ++I)
	{
		for (int K = 0; K < 3; ++K)
		{
			const double Side = Rng.Next() < 0.5 ? -1.0 : 1.0;
			const double Reach = Rng.Next();
			const V3 P = FramePoint(Samples[I], Side * (Samples[I].HalfWidth + 13.5 + 80.0 * Reach * Reach), 0);
			const double Z = Track.TerrainHeight(P.X, P.Y);
			const double Pick = Rng.Next(), Yaw = Rng.Range(0, kPi), Scale = Rng.Next();
			if (RoadClearance(Track, P.X, P.Y) < 13.0 || !IsFree(P.X, P.Y, 4.0)) { continue; }
			if (Pick < 0.12)
			{
				if (Z > SeaLevel - 1.5) { Out.Rocks.push_back({ P.X, P.Y, Z - 0.4, Yaw * 2.0, 1.5 + 3.5 * Scale }); }
			}
			else if (Z > SeaLevel + 2.5)
			{
				AddTree(Get(Surface::Foliage), { P.X, P.Y, Z - 0.3 }, Yaw, 7.0 + 6.0 * Scale, static_cast<int>(Pick * 1000) % 4);
			}
		}
	}

	// Sky picture on the inside of a dome.
	constexpr int Around = 48, Rings = 12;
	auto Dome = [](int A, int R)
	{
		const double Az = 2 * kPi * A / Around, El = Lerp(-0.12, kPi * 0.5, static_cast<double>(R) / Rings);
		return V3{ std::cos(El) * std::cos(Az) * SkyRadius, std::cos(El) * std::sin(Az) * SkyRadius, std::sin(El) * SkyRadius };
	};
	auto DomeUv = [](int A, int R) { return Uv{ static_cast<double>(A) / Around, 0.5 - Lerp(-0.12, kPi * 0.5, static_cast<double>(R) / Rings) / kPi }; };
	for (int R = 0; R < Rings; ++R)
	{
		for (int A = 0; A < Around; ++A)
		{
			const V3 P = Dome(A, R);
			AddQuad(Get(Surface::Sky), { P, Dome(A + 1, R), Dome(A + 1, R + 1), Dome(A, R + 1) },
				{ DomeUv(A, R), DomeUv(A + 1, R), DomeUv(A + 1, R + 1), DomeUv(A, R + 1) }, P * -1.0);
		}
	}
	return Out;
}
}
