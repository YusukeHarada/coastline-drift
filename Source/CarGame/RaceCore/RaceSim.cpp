#include "RaceSim.h"

#include <algorithm>
#include <cmath>

namespace racecore
{
RaceSim::RaceSim(const TrackModel& InTrack, const IGround* InGround, int InLaps)
	: Course(InTrack), Ground(InGround), Laps(std::max(1, InLaps))
{
	Reset();
}

void RaceSim::Reset()
{
	Field.assign(NumRacers, Racer());
	for (int I = 0; I < NumRacers; ++I)
	{
		Racer& R = Field[I];
		const double GridS = -8.0 - 9.0 * I;
		const double Room = std::max(0.0, Course.At(GridS).HalfWidth - 2.0);
		const double GridLane = (I % 2 == 0 ? -1.0 : 1.0) * std::min(3.0, Room);
		PlaceCar(Course, Ground, GridS, GridLane, R.Car);
		R.Distance = GridS;
		if (I != PlayerIndex)
		{
			// Rivals corner on grip alone; the front of the grid is quicker.
			R.Spec.TopSpeed = 65.0 - 0.75 * I;
			R.Spec.Accel = 12.5 - 0.3 * I;
			R.Spec.GripLateral = 27.0 - 0.4 * I;
			R.HomeLane = R.Lane = GridLane + ((I * 7) % 5 - 2) * 0.5;
		}
	}
	CurrentPhase = RacePhase::Title;
	CountdownLeft = 0;
	Clock = 0;
}

void RaceSim::StartRace()
{
	Reset();
	CurrentPhase = RacePhase::Countdown;
	CountdownLeft = 3.0;
}

double RaceSim::Gap(int From, int To) const
{
	const double D = Course.WrapS(Field[To].Car.Track.S - Field[From].Car.Track.S);
	return D > Course.Length() * 0.5 ? D - Course.Length() : D;
}

int RaceSim::RankOf(int Index) const
{
	const Racer& Me = Field[Index];
	int Rank = 1;
	for (int I = 0; I < NumRacers; ++I)
	{
		if (I == Index) { continue; }
		const Racer& R = Field[I];
		const bool bAhead = (R.bFinished && Me.bFinished)
			? (R.FinishTime < Me.FinishTime || (R.FinishTime == Me.FinishTime && I < Index))
			: (R.bFinished != Me.bFinished) ? R.bFinished
			: R.Distance > Me.Distance;
		if (bAhead) { ++Rank; }
	}
	return Rank;
}

int RaceSim::CurrentLap(int Index) const { return std::min(Laps, Field[Index].LapsDone + 1); }

bool RaceSim::IsWrongWay(int Index) const
{
	const CarState& C = Field[Index].Car;
	return C.Speed > 3.0 && std::cos(C.Course - C.Track.Frame.Yaw) < -0.3;
}

CarInput RaceSim::DriveAI(int Index, double Dt)
{
	Racer& Me = Field[Index];
	const CarState& C = Me.Car;

	// Pull out around slower traffic, otherwise ease back to the home lane.
	double WantedLane = Me.HomeLane;
	for (int I = 0; I < NumRacers; ++I)
	{
		if (I == Index) { continue; }
		const double Ahead = Gap(Index, I);
		const CarState& O = Field[I].Car;
		if (Ahead > 0 && Ahead < 22.0 && O.Speed < C.Speed + 1.0 && std::fabs(O.Track.Lateral - C.Track.Lateral) < 2.6)
		{
			WantedLane = O.Track.Lateral + (O.Track.Lateral > 0 ? -3.6 : 3.6);
			break;
		}
	}
	const double Edge = std::max(0.0, C.Track.Frame.HalfWidth - 2.2);
	Me.Lane += (Clamp(WantedLane, -Edge, Edge) - Me.Lane) * (1.0 - std::exp(-1.5 * Dt));

	const TrackSample Aim = Course.At(C.Track.S + 10.0 + C.Speed * 0.4);
	const double Tx = Aim.X - std::sin(Aim.Yaw) * Me.Lane;
	const double Ty = Aim.Y + std::cos(Aim.Yaw) * Me.Lane;

	CarInput Out;
	Out.Steer = Clamp(WrapAngle(std::atan2(Ty - C.Y, Tx - C.X) - C.Course) * 5.0, -1.0, 1.0);

	double Allowed = 1e9;
	for (double D = 0; D < 150.0; D += 6.0)
	{
		const double K = std::fabs(Course.At(C.Track.S + D).Curvature);
		const double Corner2 = Me.Spec.GripLateral * 0.85 / std::max(K, 1e-5);
		Allowed = std::min(Allowed, std::sqrt(Corner2 + 2.0 * 14.0 * D));
	}
	Out.Throttle = C.Speed < Allowed ? 1.0 : 0.3; // stay above the drift trigger
	if (C.Speed > Allowed + 1.0)
	{
		Out.Brake = std::fabs(C.Steer) > 0.3 ? 0.19 : 0.7; // light braking mid-corner
	}
	return Out;
}

void RaceSim::ResolveContacts()
{
	const double LongSize = 4.4, SideSize = 1.95;
	for (int A = 0; A < NumRacers; ++A)
	{
		for (int B = A + 1; B < NumRacers; ++B)
		{
			const double D = Gap(A, B);
			if (std::fabs(D) >= LongSize) { continue; }
			CarState& Ca = Field[A].Car;
			CarState& Cb = Field[B].Car;
			const double Side = Cb.Track.Lateral - Ca.Track.Lateral;
			if (std::fabs(Side) >= SideSize || std::fabs(Ca.Z - Cb.Z) > 1.3) { continue; }

			const double LongOverlap = LongSize - std::fabs(D);
			const double SideOverlap = SideSize - std::fabs(Side);
			if (LongOverlap < SideOverlap)
			{
				// Rear-end shunt: the follower loses speed, the leader gets a nudge.
				CarState& Rear = D > 0 ? Ca : Cb;
				CarState& Front = D > 0 ? Cb : Ca;
				if (Rear.Speed > Front.Speed)
				{
					const double Diff = Rear.Speed - Front.Speed;
					Rear.Speed = std::max(0.0, Front.Speed - 0.15 * Diff);
					Front.Speed += 0.25 * Diff;
				}
				Rear.X -= std::cos(Rear.Track.Frame.Yaw) * LongOverlap;
				Rear.Y -= std::sin(Rear.Track.Frame.Yaw) * LongOverlap;
			}
			else
			{
				const double Push = 0.5 * SideOverlap * (Side >= 0 ? 1.0 : -1.0);
				Ca.X += std::sin(Ca.Track.Frame.Yaw) * Push;
				Ca.Y -= std::cos(Ca.Track.Frame.Yaw) * Push;
				Cb.X -= std::sin(Cb.Track.Frame.Yaw) * Push;
				Cb.Y += std::cos(Cb.Track.Frame.Yaw) * Push;
			}
		}
	}
}

void RaceSim::UpdateLaps(Racer& R)
{
	if (R.bFinished || R.Distance < (R.LapsDone + 1) * Course.Length()) { return; }
	const double LapTime = Clock - R.LapStart;
	R.LapStart = Clock;
	if (R.BestLap <= 0 || LapTime < R.BestLap) { R.BestLap = LapTime; }
	if (++R.LapsDone >= Laps)
	{
		R.bFinished = true;
		R.FinishTime = Clock;
	}
}

void RaceSim::Step(const CarInput& PlayerInput, double Dt)
{
	if (CurrentPhase == RacePhase::Title) { return; }
	if (CurrentPhase == RacePhase::Countdown)
	{
		CountdownLeft -= Dt;
		if (CountdownLeft > 0) { return; }
		CurrentPhase = RacePhase::Racing;
	}
	Clock += Dt;

	for (int I = 0; I < NumRacers; ++I)
	{
		Racer& R = Field[I];
		const bool bPlayer = I == PlayerIndex;
		CarInput Input = (bPlayer && !bAutoPlayer && !R.bFinished) ? PlayerInput : DriveAI(I, Dt);
		if (R.bFinished && R.Car.Speed > 35.0) { Input.Throttle = 0.3; } // cool-down lap

		R.bSlipstream = false;
		for (int J = 0; J < NumRacers && R.Car.Speed > 35.0; ++J)
		{
			const double Ahead = Gap(I, J);
			if (J != I && Ahead > 4.0 && Ahead < 28.0
				&& std::fabs(Field[J].Car.Track.Lateral - R.Car.Track.Lateral) < 1.6) { R.bSlipstream = true; }
		}
		double TopScale = R.bSlipstream ? 1.06 : 1.0;
		if (!bPlayer)
		{
			// Gentle rubber-banding keeps the pack within reach.
			const double Lead = R.Distance - Field[PlayerIndex].Distance;
			TopScale *= Lead > 200.0 ? 0.96 : (Lead < -120.0 ? 1.03 : 1.0);
		}
		StepCar(Course, Ground, R.Spec, Input, TopScale, R.bSlipstream ? 4.0 : 0.0, R.Car, Dt);
	}
	ResolveContacts();
	for (Racer& R : Field)
	{
		// Accumulated distance: driving backwards over the line never counts a lap.
		R.Car.Track = Course.Project(R.Car.X, R.Car.Y, R.Car.Track.S);
		double Delta = R.Car.Track.S - Course.WrapS(R.Distance);
		if (Delta > Course.Length() * 0.5) { Delta -= Course.Length(); }
		if (Delta < -Course.Length() * 0.5) { Delta += Course.Length(); }
		R.Distance += Delta;
		UpdateLaps(R);
	}
	if (Player().bFinished) { CurrentPhase = RacePhase::Finished; }
}

void RaceSim::Advance(double FrameTime, const CarInput& PlayerInput)
{
	const double Time = Clamp(FrameTime, 0.0, 0.1);
	const int Steps = std::max(1, static_cast<int>(std::ceil(Time * 120.0 - 1e-6)));
	for (int I = 0; I < Steps; ++I) { Step(PlayerInput, Time / Steps); }
}
}
