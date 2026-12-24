// The engine sound on its own, because browsers make sound in a separate place.
#include "EngineSynth.h"

namespace
{
racecore::EngineSynth Synth;
float Samples[4096];
}

extern "C" __attribute__((export_name("render"))) const float* Render(int Count, float Rate, float Rpm, float Load, float Squeal, float Wind)
{
	Synth.Render(Samples, Count < 4096 ? Count : 4096, Rate, Rpm, Load, Squeal, Wind);
	return Samples;
}
