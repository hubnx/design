<Frame name="Crowdfunding banner" w={1280} h={720} flex="col" p={42} bg="#E4F0DE">
  <Frame name="Campaign ⇄" w="fill" h="fill" flex="row" gap={48}>
    <Rectangle name="Cinema photo?" w="fill" h="fill" roundedTL={280} roundedTR={280} roundedBL={12} roundedBR={12} fills={[linearGradient([['#F9DBA8', 0], ['#D6AF90', 0.44], ['#6C8681', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Appeal" w="fill" h="fill" flex="col" justify="center" gap={22}>
      <Text name="Kicker?" w="fill" font="Caveat" weight={700} size={44} color="#326546">Save our screen!</Text>
      <Text name="Project" w="fill" font="Poppins" weight={800} size={72} lineHeight="108%" letterSpacing="-2%" color="#103D33">Reopen the Bijou Cinema</Text>
      <Text name="Goal" w="fill" font="Poppins" weight={600} size={28} color="#103D33">$18,000 of $24,000 raised</Text>
      <Frame name="Progress decoration?" w="fill" h="hug" flex="row" gap={8}>
        <Rectangle name="First quarter" w="fill" h={16} rounded={8} bg="#267150" />
        <Rectangle name="Second quarter" w="fill" h={16} rounded={8} bg="#267150" />
        <Rectangle name="Third quarter" w="fill" h={16} rounded={8} bg="#267150" />
        <Rectangle name="Still needed" w="fill" h={16} rounded={8} bg="#ABCAB0" />
      </Frame>
      <Text name="Deadline" w="fill" font="Poppins" weight={500} size={24} color="#103D33">Donate by May 1, 2027 to fix the roof.</Text>
      <Frame name="Donation link" w="fill" h="hug" flex="col" px={20} py={14} bg="#103D33" rounded={12}>
        <Text name="Pledge" w="fill" textAlign="center" font="Poppins" weight={700} size={26} color="#F4FFCA">Give at bijoucinema.org/roof</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
