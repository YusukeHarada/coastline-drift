// The same race run without a browser, printed once per second.
#include "../bridge.cpp"

#include <cstdio>

int main()
{
	Init();
	Start();
	for (int Tick = 0; Tick < 180 * 60; ++Tick)
	{
		AdvanceDemo(1.0 / 60);
		if (Tick % 60 == 0)
		{
			for (int I = 0; I < 16; ++I) { std::printf("%.6g ", Race()[I]); }
			std::printf("\n");
		}
	}
}
