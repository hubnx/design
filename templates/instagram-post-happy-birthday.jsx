<Frame name="Happy birthday" w={1080} h={1080} flex="col" p={64} gap={32} bg="#FFD23F">
  <Frame name="Party ⇄" w="fill" h="fill" flex="col" gap={40} items="center" justify="center">
    <Frame name="Cake?" w="hug" h="hug" flex="col" items="center">
      <Frame name="Candles" w="hug" h="hug" flex="row" gap={82} items="end">
        {[86, 112, 86].map(height => <Frame name="Candle" w="hug" h="hug" flex="col" gap={6} items="center">
          <Vector name="Flame" w={34} h={48} bg="#C9184A" d="M17 0Q34 24 34 32A17 16 0 1 1 0 32Q0 24 17 0Z" />
          <Rectangle name="Wax" w={24} h={height} rounded={8} bg="#3A0CA3" />
        </Frame>)}
      </Frame>
      <Vector name="Icing" w={430} h={104} bg="#FFFFFF" d="M28 0H402Q430 0 430 28V62Q430 82 408 82Q386 82 386 62Q386 50 365 50Q344 50 344 76Q344 104 318 104Q292 104 292 76Q292 50 258 50Q224 50 224 68Q224 88 200 88Q176 88 176 68Q176 50 147 50Q118 50 118 74Q118 98 94 98Q70 98 70 74Q70 50 48 50Q26 50 26 62Q26 78 13 78Q0 78 0 62V28Q0 0 28 0Z" />
      <Rectangle name="Sponge" w={430} h={90} bg="#C9184A" />
      <Rectangle name="Plate" w={540} h={20} rounded={10} bg="#3A0CA3" />
    </Frame>
    <Frame name="Wishes" w="fill" h="hug" flex="col" gap={16} items="center">
      <Text name="Greeting" w="fill" textAlign="center" size={112} font="Poppins" weight={900} lineHeight="108%" letterSpacing="-2%" color="#3A0CA3">Happy birthday</Text>
      <Text name="Birthday person" w="fill" textAlign="center" size={150} font="Caveat" weight={700} lineHeight="100%" color="#A3103D">Priya!</Text>
      <Text name="Wish?" w="fill" textAlign="center" size={38} font="DM Sans" weight={500} color="#2A0A70">May your year be as sweet as this cake.</Text>
    </Frame>
  </Frame>
  <Frame name="From" w="fill" h="hug" flex="row" justify="center" py={22} px={28} rounded={999} bg="#3A0CA3">
    <Text name="Sender" size={32} font="DM Sans" weight={700} color="#FFFFFF">With love from all of us on the second floor</Text>
  </Frame>
</Frame>
