#include "TrackModel.h"

#include <algorithm>
#include <cmath>

namespace racecore
{
double Clamp(double V, double Lo, double Hi) { return V < Lo ? Lo : (V > Hi ? Hi : V); }
double Lerp(double A, double B, double T) { return A + (B - A) * T; }

double SmoothStep(double Lo, double Hi, double V)
{
	const double T = Clamp((V - Lo) / (Hi - Lo), 0.0, 1.0);
	return T * T * (3.0 - 2.0 * T);
}

double WrapAngle(double A)
{
	A = std::fmod(A + kPi, 2.0 * kPi);
	return A < 0 ? A + kPi : A - kPi;
}

static double CatmullRom(double P0, double P1, double P2, double P3, double T)
{
	return 0.5 * (2 * P1 + (P2 - P0) * T + (2 * P0 - 5 * P1 + 4 * P2 - P3) * T * T
		+ (3 * P1 - P0 - 3 * P2 + P3) * T * T * T);
}

TrackModel::TrackModel(const std::vector<ControlPoint>& Points, double Spacing)
{
	// 1) Densely evaluate the closed spline, 2) resample at a constant spacing.
	const int NumPoints = static_cast<int>(Points.size());
	const int Sub = 60;
	std::vector<ControlPoint> Dense;
	Dense.reserve(static_cast<size_t>(NumPoints * Sub + 1));
	for (int I = 0; I < NumPoints; ++I)
	{
		const ControlPoint& A = Points[(I + NumPoints - 1) % NumPoints];
		const ControlPoint& B = Points[I];
		const ControlPoint& C = Points[(I + 1) % NumPoints];
		const ControlPoint& D = Points[(I + 2) % NumPoints];
		for (int J = 0; J < Sub; ++J)
		{
			const double T = static_cast<double>(J) / Sub;
			Dense.push_back({CatmullRom(A.X, B.X, C.X, D.X, T), CatmullRom(A.Y, B.Y, C.Y, D.Y, T),
				CatmullRom(A.Z, B.Z, C.Z, D.Z, T), Lerp(B.HalfWidth, C.HalfWidth, T)});
		}
	}
	const ControlPoint First = Dense.front();
	Dense.push_back(First);

	std::vector<double> Dist(Dense.size(), 0.0);
	for (size_t I = 1; I < Dense.size(); ++I)
	{
		Dist[I] = Dist[I - 1] + std::hypot(Dense[I].X - Dense[I - 1].X, Dense[I].Y - Dense[I - 1].Y);
	}
	TotalLength = Dist.back();
	const int Count = std::max(20, static_cast<int>(std::lround(TotalLength / Spacing)));
	Step = TotalLength / Count;

	Data.resize(static_cast<size_t>(Count));
	size_t K = 0;
	for (int I = 0; I < Count; ++I)
	{
		const double Target = I * Step;
		while (K + 2 < Dense.size() && Dist[K + 1] < Target) { ++K; }
		const double T = (Target - Dist[K]) / std::max(1e-9, Dist[K + 1] - Dist[K]);
		TrackSample& Out = Data[I];
		Out.X = Lerp(Dense[K].X, Dense[K + 1].X, T);
		Out.Y = Lerp(Dense[K].Y, Dense[K + 1].Y, T);
		Out.Z = Lerp(Dense[K].Z, Dense[K + 1].Z, T);
		Out.HalfWidth = Lerp(Dense[K].HalfWidth, Dense[K + 1].HalfWidth, T);
	}
	for (int I = 0; I < Count; ++I)
	{
		const TrackSample& Prev = Data[(I + Count - 1) % Count];
		const TrackSample& Next = Data[(I + 1) % Count];
		Data[I].Yaw = std::atan2(Next.Y - Prev.Y, Next.X - Prev.X);
		Data[I].Slope = (Next.Z - Prev.Z) / (2 * Step);
	}
	for (int I = 0; I < Count; ++I)
	{
		const double Before = Data[(I + Count - 1) % Count].Yaw;
		const double After = Data[(I + 1) % Count].Yaw;
		Data[I].Curvature = WrapAngle(After - Before) / (2 * Step);
	}
}

TrackModel TrackModel::MakeTestCourse()
{
	return TrackModel({
		{0, 0, 6, 9}, {200, 0, 6, 9}, {400, 0, 6, 9}, {590, 20, 7, 9},         // seaside straight
		{740, 110, 9, 9}, {790, 270, 13, 9}, {700, 400, 18, 9},                // long right
		{545, 440, 23, 8}, {440, 540, 28, 8}, {490, 690, 34, 8},               // climbing S bends
		{470, 840, 40, 8}, {320, 905, 45, 8}, {150, 850, 42, 8},               // summit
		{50, 710, 34, 8}, {-70, 610, 30, 8}, {-230, 570, 25, 8},               // downhill
		{-345, 450, 17, 8}, {-335, 290, 11, 9}, {-290, 130, 7, 9}, {-170, 25, 6, 9}, // back to the coast
	});
}

double TrackModel::WrapS(double S) const
{
	S = std::fmod(S, TotalLength);
	return S < 0 ? S + TotalLength : S;
}

TrackSample TrackModel::At(double S) const
{
	const double U = WrapS(S) / Step;
	const int Count = static_cast<int>(Data.size());
	const int I = static_cast<int>(U) % Count;
	const double T = Clamp(U - std::floor(U), 0.0, 1.0);
	const TrackSample& A = Data[I];
	const TrackSample& B = Data[(I + 1) % Count];

	TrackSample Out;
	Out.X = Lerp(A.X, B.X, T);
	Out.Y = Lerp(A.Y, B.Y, T);
	Out.Yaw = WrapAngle(A.Yaw + WrapAngle(B.Yaw - A.Yaw) * T);
	Out.Curvature = Lerp(A.Curvature, B.Curvature, T);
	Out.HalfWidth = Lerp(A.HalfWidth, B.HalfWidth, T);
	Out.Slope = Lerp(A.Slope, B.Slope, T);
	// Hermite height: no kinks at samples, so cars only take off on real crests.
	const double T2 = T * T, T3 = T2 * T;
	Out.Z = (2 * T3 - 3 * T2 + 1) * A.Z + (T3 - 2 * T2 + T) * Step * A.Slope
		+ (3 * T2 - 2 * T3) * B.Z + (T3 - T2) * Step * B.Slope;
	return Out;
}

TrackPosition TrackModel::Project(double X, double Y, double HintS) const
{
	const int Count = static_cast<int>(Data.size());
	const int Center = static_cast<int>(WrapS(HintS) / Step);
	double BestD2 = 1e30, BestS = 0;
	for (int Offset = -8; Offset <= 8; ++Offset)
	{
		const int I = (Center + Offset + Count) % Count;
		const TrackSample& A = Data[I];
		const TrackSample& B = Data[(I + 1) % Count];
		const double Dx = B.X - A.X, Dy = B.Y - A.Y;
		const double T = Clamp(((X - A.X) * Dx + (Y - A.Y) * Dy) / (Dx * Dx + Dy * Dy), 0.0, 1.0);
		const double Ex = X - A.X - Dx * T, Ey = Y - A.Y - Dy * T;
		const double D2 = Ex * Ex + Ey * Ey;
		if (D2 < BestD2) { BestD2 = D2; BestS = (I + T) * Step; }
	}
	TrackPosition Out;
	Out.S = WrapS(BestS);
	Out.Frame = At(Out.S);
	Out.Lateral = -(X - Out.Frame.X) * std::sin(Out.Frame.Yaw) + (Y - Out.Frame.Y) * std::cos(Out.Frame.Yaw);
	return Out;
}

double TrackModel::TerrainHeight(double X, double Y) const
{
	double MinD2 = 1e30, WeightSum = 0, HeightSum = 0, LowestNear = 1e30;
	for (const TrackSample& P : Data)
	{
		const double D2 = (P.X - X) * (P.X - X) + (P.Y - Y) * (P.Y - Y);
		MinD2 = std::min(MinD2, D2);
		const double W = 1.0 / ((D2 + 100.0) * (D2 + 100.0));
		WeightSum += W;
		HeightSum += W * P.Z;
		if (D2 < 45.0 * 45.0) { LowestNear = std::min(LowestNear, P.Z); }
	}
	const double Base = std::min(HeightSum / WeightSum, LowestNear) - 2.0;
	const double Away = Clamp(std::sqrt(MinD2) - 45.0, 0.0, 260.0);
	const double Rolling = 0.5 + 0.25 * std::sin(X * 0.021 + 1.3) + 0.25 * std::cos(Y * 0.017 + X * 0.008);
	// Shore in the south, hills in the north.
	const double Shore = Base - Away * 0.12;
	const double Hills = Base + Away * 0.35 * Rolling;
	return Lerp(Shore, Hills, SmoothStep(100.0, 600.0, Y));
}
}
