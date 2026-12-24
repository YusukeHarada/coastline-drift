// Tiny procedural engine / tyre / wind sound, so no audio assets are needed.
#pragma once

#include <cmath>

namespace racecore
{
struct EngineSynth
{
	// Rpm, Load, Squeal, Wind are all 0..1.
	void Render(float* Out, int NumSamples, float SampleRate, float Rpm, float Load, float Squeal, float Wind)
	{
		const float Tau = 6.2831853f;
		for (int I = 0; I < NumSamples; ++I)
		{
			SmoothRpm += (Rpm - SmoothRpm) * 0.0006f;
			SmoothLoad += (Load - SmoothLoad) * 0.0005f;
			SmoothSqueal += (Squeal - SmoothSqueal) * 0.0008f;
			Phase += (45.0f + 190.0f * SmoothRpm) / SampleRate;
			if (Phase >= 2.0f) { Phase -= 2.0f; }
			SquealPhase += (900.0f + 140.0f * NoiseLow) / SampleRate;
			if (SquealPhase >= 1.0f) { SquealPhase -= 1.0f; }

			const float Tone = 0.55f * std::sin(Tau * Phase) + 0.45f * std::sin(Tau * Phase * 0.5f)
				+ 0.35f * std::sin(Tau * Phase * 2.0f) + 0.25f * SmoothRpm * std::sin(Tau * Phase * 3.0f);
			const float Motor = std::tanh(Tone * (1.2f + 2.5f * SmoothLoad)) * (0.10f + 0.10f * SmoothLoad);

			Seed = Seed * 1664525u + 1013904223u;
			const float Noise = static_cast<float>(Seed >> 16) / 32768.0f - 1.0f;
			NoiseLow += (Noise - NoiseLow) * 0.05f;
			const float Tyre = SmoothSqueal * (0.07f * std::sin(Tau * SquealPhase) + 0.10f * NoiseLow);
			Out[I] = Motor + Tyre + Wind * Wind * 0.12f * NoiseLow;
		}
	}

private:
	float Phase = 0, SquealPhase = 0;
	float SmoothRpm = 0, SmoothLoad = 0, SmoothSqueal = 0, NoiseLow = 0;
	unsigned int Seed = 1;
};
}
