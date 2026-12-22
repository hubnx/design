<Frame name="Lost pet" w={816} h={1056} flex="col" p={48} gap={24} bg="#FFFFFF">
  <Frame name="Alert" w="fill" h="hug" flex="col" py={28} px={32} gap={8} rounded={18} bg="#B91C1C" items="center">
    <Text name="Headline" w="fill" size={96} font="Montserrat" weight={900} lineHeight="95%" textAlign="center" color="#FFFFFF">LOST DOG</Text>
    <Text name="Subhead" w="fill" size={26} font="Inter" weight={600} textAlign="center" color="#FEF2F2">Answers to Milo · Friendly but shy</Text>
  </Frame>
  <Frame name="Main ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Rectangle name="Pet photo" w="fill" h="fill" rounded={20} fills={[linearGradient([['#FED7AA', 0], ['#FB923C', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Details" w="fill" h="hug" flex="col" p={28} gap={12} rounded={18} bg="#FEF2F2">
      <Text name="Last seen" w="fill" size={28} font="Montserrat" weight={800} color="#7F1D1D">Last seen May 12 near Brookside Park</Text>
      <Text name="Traits?" w="fill" size={21} font="Inter" weight={500} lineHeight="145%" color="#1E293B">Brown and white shepherd mix, 45 lbs, floppy ears. Wearing a blue nylon collar with a silver tag. Microchipped.</Text>
      <Text name="Reward?" w="fill" size={22} font="Inter" weight={700} color="#991B1B">$250 reward · Please do not chase — call right away</Text>
    </Frame>
  </Frame>
  <Frame name="Contact" w="fill" h="hug" flex="col" py={24} px={32} gap={6} rounded={18} bg="#0F172A" items="center">
    <Text name="Phone" w="fill" size={42} font="Montserrat" weight={800} textAlign="center" color="#FFFFFF">CALL OR TEXT (503) 555-0194</Text>
    <Text name="Owner?" w="fill" size={20} font="Inter" weight={500} textAlign="center" color="#E2E8F0">Ask for Hannah · Any hour, day or night</Text>
  </Frame>
</Frame>
