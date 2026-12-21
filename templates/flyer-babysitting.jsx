<Frame name="Babysitting" w={816} h={1056} flex="col" p={40} gap={24} bg="#FCE2DF">
  <Frame name="Sitter ⇄" w="fill" h="fill" flex="col" items="center" gap={18} justify="center">
    <Frame name="Portrait" w="fill" h="hug" flex="col" items="center" gap={10} justify="center">
      <Ellipse name="Sitter photo?" w={284} h={284} fills={[linearGradient([['#B1A6EC', 0], ['#F2B6C5', 0.6], ['#FFD585', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Text name="Greeting" w="fill" textAlign="center" size={58} font="Caveat" weight={700} color="#783265">Hi, I’m Nora Lee!</Text>
      <Text name="Service" w="fill" textAlign="center" size={84} lineHeight="115%" font="Poppins" weight={800} color="#352452">Babysitting</Text>
    </Frame>
    <Frame name="Evenings" w="fill" h="hug" flex="col" items="center" gap={20} justify="center">
      <Text name="Note?" w="fill" textAlign="center" size={26} font="Poppins" weight={400} color="#563963">I’ll bring my favorite books. Your kids can pick the bedtime story.</Text>
      <Frame name="Availability" w="fill" h="hug" flex="col" gap={8} py={24} px={18} rounded={44} bg="#FFF8F1">
        <Text name="Rate and ages" w="fill" textAlign="center" size={32} font="Poppins" weight={700} color="#783265">$18 an hour · Ages 3 and up</Text>
        <Text name="Hours" w="fill" textAlign="center" size={24} font="Poppins" weight={500} color="#352452">Fridays from Jan 8 · 5 to 10 pm</Text>
        <Text name="Area" w="fill" textAlign="center" size={24} font="Poppins" weight={500} color="#352452">At your home in Oak Park</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Contact" w="fill" h="hug" flex="row" items="center" justify="center" gap={16} py={18} px={18} rounded={999} bg="#352452">
    <Vector name="Moon decoration?" w={48} h={48} bg="#FFDA82" d="M31 0A24 24 0 1 0 48 30A20 20 0 0 1 31 0Z M38 2Q39 10 47 11Q39 12 38 20Q37 12 29 11Q37 10 38 2Z" />
    <Text name="Booking" size={32} font="Poppins" weight={700} color="#FFFFFF">Text me at (708) 555-0162</Text>
  </Frame>
</Frame>
