"""Test both Gemini calls (overlays + caption) separately."""
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
from dotenv import load_dotenv
load_dotenv()

import repurpose_v2_ai as ai

TRANSCRIPT = """
So basically what happened was, my buddy Dave walks into the bar already convinced 
he knows everything about craft beer. Like, confidently wrong energy. And he starts 
telling the bartender - who's literally won awards for brewing - that IPAs are just 
"regular beer with more hops thrown in." The bartender's face. I can't. Dave doubled 
down for a full ten minutes while the guy just stared at him.
"""

print("=== Testing overlay generation ===")
overlays = ai._generate_overlays(TRANSCRIPT)
print(f"Got {len(overlays)} overlays:")
for i, o in enumerate(overlays[:5], 1):
    print(f"  {i}. {o}")
print("  ...")

print("\n=== Testing caption generation ===")
caption = ai._generate_caption(TRANSCRIPT)
print(f"Caption ({len(caption)} chars):\n{caption}")
