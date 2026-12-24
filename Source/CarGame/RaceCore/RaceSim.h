// Race rules, rivals, slipstream and car-to-car contact.
#pragma once

#include "CarSim.h"

#include <vector>

namespace racecore
{
enum class RacePhase { Title, Countdown, Racing, Finished };

struct Racer
{
	CarSpec Spec;
	CarState Car;
	double Distance = 0; // from the start line; negative on the grid
	double LapStart = 0;
	double BestLap = 0;  // 0 = none yet
	int LapsDone = 0;
	bool bFinished = false;
	double FinishTime = 0;
	bool bSlipstream = false;
	double Lane = 0;     // AI target offset
	double HomeLane = 0;
};

class RaceSim
{
public:
	static constexpr int NumRacers = 12;
	static constexpr int PlayerIndex = NumRacers - 1; // starts from the back

	RaceSim(const TrackModel& InTrack, const IGround* InGround, int InLaps);

	void Reset();     // back to the grid, title phase
	void StartRace(); // begin the countdown
	// Advances by a frame of any length, using small equal sub-steps.
	void Advance(double FrameTime, const CarInput& PlayerInput);

	const std::vector<Racer>& Racers() const { return Field; }
	std::vector<Racer>& Racers() { return Field; }
	const Racer& Player() const { return Field[PlayerIndex]; }
	RacePhase Phase() const { return CurrentPhase; }
	double Countdown() const { return CountdownLeft; }
	double RaceTime() const { return Clock; }
	int NumLaps() const { return Laps; }
	int RankOf(int Index) const; // 1 = leader
	int CurrentLap(int Index) const;
	bool IsWrongWay(int Index) const;

	bool bAutoPlayer = false; // lets the AI drive the player car (tests)

private:
	void Step(const CarInput& PlayerInput, double Dt);
	CarInput DriveAI(int Index, double Dt);
	void ResolveContacts();
	void UpdateLaps(Racer& R);
	double Gap(int From, int To) const; // signed distance ahead along the course

	const TrackModel& Course;
	const IGround* Ground;
	const int Laps;
	std::vector<Racer> Field;
	RacePhase CurrentPhase = RacePhase::Title;
	double CountdownLeft = 0;
	double Clock = 0;
};
}
