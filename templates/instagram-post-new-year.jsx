<Frame name="New year" w={1080} h={1080} flex="col" p={72} gap={32} bg="#14123A">
  <Frame name="Midnight ⇄" w="fill" h="fill" flex="col" gap={32} items="center" justify="center">
    <Frame name="Fireworks?" w="fill" h="hug" flex="row" justify="center" gap={96} items="center">
      <Star name="Small burst" points={12} innerRadius={0.18} w={120} h={120} bg="#7AE7C7" />
      <Star name="Big burst" points={16} innerRadius={0.2} w={220} h={220} bg="#FFD166" />
      <Star name="Far burst" points={10} innerRadius={0.18} w={150} h={150} bg="#FF8FA3" />
    </Frame>
    <Frame name="Countdown" w="fill" h="hug" flex="col" items="center" gap={4}>
      <Text name="Greeting" w="fill" textAlign="center" size={76} font="Playfair Display" weight={600} italic={true} color="#FFFFFF">Happy New Year</Text>
      <Text name="Year" w="fill" textAlign="center" size={430} font="Bebas Neue" lineHeight="92%" letterSpacing="2%" color="#FFD166">2027</Text>
      <Text name="Wish?" w="fill" textAlign="center" size={36} font="DM Sans" weight={500} color="#7AE7C7">Thank you for a lovely year. Here’s to the next one.</Text>
    </Frame>
  </Frame>
  <Rectangle name="Horizon?" w="fill" h={3} bg="#7AE7C7" />
  <Frame name="Sign off" w="fill" h="hug" flex="col" gap={6} items="center">
    <Text name="Business" w="fill" textAlign="center" size={34} font="DM Sans" weight={700} color="#FFFFFF">Juniper Street Coffee</Text>
    <Text name="Reopening" w="fill" textAlign="center" size={30} font="DM Sans" weight={500} color="#FFFFFF">We’re back Saturday, January 2 at 8 am</Text>
  </Frame>
</Frame>
